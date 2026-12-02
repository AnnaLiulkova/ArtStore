from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import any_staff, log_action
from app.db.session import get_db
from app.models import (
    Employee, FinanceCategory, FinanceType, FinancialTransaction, InventoryTransaction,
    Product, PurchaseOrder, PurchaseOrderItem, PurchaseOrderStatus, Supplier, TransactionType,
)
from app.schemas import InventoryAction, PurchaseCreate, ReceiveIn
from app.services.inventory import StockError, change_stock
from app.services.serializers import purchase_out

router = APIRouter(tags=["purchasing"])


# ---------------- Закупівлі ----------------
@router.get("/purchases")
def list_purchases(status: PurchaseOrderStatus | None = None, db: Session = Depends(get_db),
                   _: Employee = Depends(any_staff)):
    stmt = select(PurchaseOrder).order_by(PurchaseOrder.id.desc())
    if status:
        stmt = stmt.where(PurchaseOrder.status == status)
    return [purchase_out(p) for p in db.scalars(stmt)]


@router.get("/purchases/{pid}")
def get_purchase(pid: int, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    po = db.get(PurchaseOrder, pid)
    if not po:
        raise HTTPException(404, "Закупівлю не знайдено")
    return purchase_out(po, full=True)


@router.post("/purchases", status_code=201)
def create_purchase(body: PurchaseCreate, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    sup = db.get(Supplier, body.supplier_id)
    if not sup or not sup.is_active:
        raise HTTPException(400, "Постачальник недоступний")
    po = PurchaseOrder(supplier_id=sup.id, employee_id=emp.id, expected_delivery=body.expected_delivery)
    total = Decimal(0)
    for it in body.items:
        if not db.get(Product, it.product_id):
            raise HTTPException(400, f"Товар #{it.product_id} не знайдено")
        po.items.append(PurchaseOrderItem(product_id=it.product_id, quantity=it.quantity,
                                          purchase_price=it.purchase_price))
        total += it.purchase_price * it.quantity
    po.total_cost = total
    db.add(po)
    db.flush()
    log_action(db, emp, "purchase_create", f"Створено закупівлю №{po.id} у «{sup.name}» на {total} грн")
    db.commit()
    return {"id": po.id}


@router.post("/purchases/{pid}/receive")
def receive_purchase(pid: int, body: ReceiveIn, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    """Надходження: перевіряє межі кількості, перераховує суму та списує витрату у фінансах."""
    po = db.get(PurchaseOrder, pid)
    if not po:
        raise HTTPException(404, "Закупівлю не знайдено")
    if po.status != PurchaseOrderStatus.pending:
        raise HTTPException(409, "Надходження вже зареєстровано або закупівлю скасовано")

    got = {r.item_id: r.received_quantity for r in body.items}
    total_in = 0
    actual_cost = Decimal(0)

    for item in po.items:
        qty = got.get(item.id, item.quantity)
        if qty < 0 or qty > item.quantity:
            raise HTTPException(
                400,
                f"Некоректна кількість для «{item.product.name}»: отримано {qty}, замовлено {item.quantity}"
            )
        item.received_quantity = qty
        if qty > 0:
            change_stock(db, item.product, qty, TransactionType.purchase, emp, f"Надходження за закупівлею №{po.id}")
            total_in += qty
            actual_cost += item.purchase_price * qty

    po.total_cost = actual_cost
    po.status = PurchaseOrderStatus.received

    log_action(db, emp, "purchase_receive", f"Надходження за закупівлею №{po.id}: {total_in} шт. на {actual_cost} грн")
    db.commit()
    return purchase_out(po, full=True)


@router.post("/purchases/{pid}/cancel")
def cancel_purchase(pid: int, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    po = db.get(PurchaseOrder, pid)
    if not po:
        raise HTTPException(404, "Закупівлю не знайдено")
    if po.status != PurchaseOrderStatus.pending:
        raise HTTPException(409, "Скасувати можна лише закупівлю в очікуванні")
    po.status = PurchaseOrderStatus.cancelled
    log_action(db, emp, "purchase_cancel", f"Скасовано закупівлю №{po.id}")
    db.commit()
    return {"ok": True}


# ---------------- Склад ----------------
@router.get("/inventory/transactions")
def transactions(limit: int = Query(100, le=500), product_id: int | None = None,
                 db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    stmt = select(InventoryTransaction).order_by(InventoryTransaction.id.desc()).limit(limit)
    if product_id:
        stmt = stmt.where(InventoryTransaction.product_id == product_id)
    return [{"id": t.id, "created_at": t.created_at, "product_id": t.product_id, "product_name": t.product.name,
             "sku": t.product.sku, "type": t.transaction_type.value, "quantity": t.quantity, "reason": t.reason,
             "employee": f"{t.employee.first_name} {t.employee.last_name}" if t.employee else "Онлайн-магазин (клієнт)"}
            for t in db.scalars(stmt)]


@router.post("/inventory/adjust", status_code=201)
def adjust(body: InventoryAction, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    """Тільки списання (брак/псування). Поповнення складу — лише через закупівлі!"""
    p = db.get(Product, body.product_id)
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    if body.type != TransactionType.write_off:
        raise HTTPException(400, "Поповнення складу можливе лише через закупівлю. Тут дозволене лише списання (write_off).")
    if body.quantity <= 0:
        raise HTTPException(400, "Кількість для списання має бути більшою за 0")

    delta = -abs(body.quantity)
    try:
        change_stock(db, p, delta, body.type, emp, body.reason)
    except StockError as e:
        raise HTTPException(409, str(e))

    log_action(db, emp, "stock_" + body.type.value, f"{p.sku} «{p.name}»: {delta:+d} шт. ({body.reason})")
    db.commit()
    return {"stock_quantity": p.stock_quantity}