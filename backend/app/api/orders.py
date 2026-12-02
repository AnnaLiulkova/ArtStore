from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import any_staff, log_action
from app.db.session import get_db
from app.models import (
    Client, ClientAddress, Employee, FinanceCategory, FinanceType, FinancialTransaction,
    Order, OrderItem, OrderStatus, Payment, PaymentMethod, Product, TransactionType,
)
from app.schemas import OrderCreate, OrderStatusIn
from app.services.inventory import StockError, change_stock
from app.services.serializers import order_out

from app.services.mailer import send_email

router = APIRouter(prefix="/orders", tags=["orders"])

FLOW = {
    OrderStatus.new: {OrderStatus.confirmed, OrderStatus.cancelled},
    OrderStatus.confirmed: {OrderStatus.paid, OrderStatus.cancelled},
    OrderStatus.paid: {OrderStatus.shipped, OrderStatus.cancelled},
    OrderStatus.shipped: {OrderStatus.completed},
    OrderStatus.completed: set(),
    OrderStatus.cancelled: set(),
}
LOYALTY_PERCENT = 5

@router.get("/{oid}/receipt")
def get_order_receipt(oid: int, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    o = db.get(Order, oid)
    if not o:
        raise HTTPException(404, "Замовлення не знайдено")
    base = order_out(o, full=True)
    return {
        "receipt_number": f"CHK-{o.id:06d}",
        "issued_at": o.created_at,
        "client_email": o.client.email,
        "order": base,
    }


@router.post("/{oid}/send-receipt")
def send_order_receipt(oid: int, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    o = db.get(Order, oid)
    if not o:
        raise HTTPException(404, "Замовлення не знайдено")

    lines_txt = "\n".join(
        f"- {i.product.name} ({i.product.sku}): {i.quantity} шт. × {i.price_at_purchase} грн"
        for i in o.items
    )
    body_txt = (
        f"Чек №CHK-{o.id:06d} до замовлення №{o.id}\n"
        f"Покупець: {o.client.first_name} {o.client.last_name}\n\n"
        f"Товари:\n{lines_txt}\n\n"
        f"Сума товарів: {o.subtotal} грн\n"
        f"Доставка: {o.delivery_fee} грн\n"
        f"Разом до сплати: {o.total_amount} грн\n"
        f"Дякуємо за покупку в ArtStore!"
    )
    sent = send_email(o.client.email, f"ArtStore — чек до замовлення №{o.id}", body_txt)
    log_action(db, emp, "receipt_send", f"Надіслано чек по замовленню №{o.id} на {o.client.email}")
    db.commit()
    return {"ok": True, "email_sent": sent}

@router.get("")
def list_orders(status: OrderStatus | None = None, q: str | None = None,
                db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    stmt = select(Order).order_by(Order.id.desc())
    if status:
        stmt = stmt.where(Order.status == status)
    if q and q.isdigit():
        stmt = stmt.where(Order.id == int(q))
    return [order_out(o) for o in db.scalars(stmt)]


@router.get("/{oid}")
def get_order(oid: int, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    o = db.get(Order, oid)
    if not o:
        raise HTTPException(404, "Замовлення не знайдено")
    data = order_out(o, full=True)
    data["allowed_next"] = [s.value for s in FLOW[o.status]]
    return data


@router.post("", status_code=201)
def create_order(body: OrderCreate, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    """Ручне створення замовлення працівником. Товар резервується одразу."""
    client = db.get(Client, body.client_id)
    if not client:
        raise HTTPException(400, "Клієнта не знайдено")
    if body.shipping_address_id:
        addr = db.get(ClientAddress, body.shipping_address_id)
        if not addr or addr.client_id != client.id:
            raise HTTPException(400, "Адреса не належить клієнту")
    order = Order(client_id=client.id, shipping_address_id=body.shipping_address_id,
                  delivery_fee=body.delivery_fee, subtotal=0, total_amount=0)
    db.add(order)
    subtotal = Decimal(0)
    try:
        for it in body.items:
            p = db.get(Product, it.product_id)
            if not p or not p.is_active:
                raise HTTPException(400, f"Товар #{it.product_id} недоступний")
            price = p.discount_price or p.base_price
            change_stock(db, p, -it.quantity, TransactionType.sale, emp, f"Резерв під замовлення клієнта {client.email}")
            order.items.append(OrderItem(product_id=p.id, quantity=it.quantity, price_at_purchase=price))
            subtotal += price * it.quantity
    except StockError as e:
        db.rollback()
        raise HTTPException(409, str(e))
    order.subtotal = subtotal
    order.total_amount = subtotal + body.delivery_fee
    db.flush()
    log_action(db, emp, "order_create", f"Створено замовлення №{order.id} на {order.total_amount} грн")
    db.commit()
    return {"id": order.id}


@router.patch("/{oid}/status")
def set_status(oid: int, body: OrderStatusIn, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    o = db.get(Order, oid)
    if not o:
        raise HTTPException(404, "Замовлення не знайдено")
    if body.status not in FLOW[o.status]:
        raise HTTPException(409, f"Перехід «{o.status.value}» → «{body.status.value}» неможливий")
    old = o.status
    o.status = body.status

    if body.status == OrderStatus.cancelled:
        for i in o.items:
            change_stock(db, i.product, i.quantity, TransactionType.return_, emp, f"Скасування замовлення №{o.id}")
        if old == OrderStatus.paid:
            db.add(FinancialTransaction(
                finance_type=FinanceType.expense,
                category=FinanceCategory.refund,
                amount=o.total_amount,
                payment_method="card",
                reference_id=o.id,
                description=f"Повернення коштів за скасоване замовлення №{o.id}",
                employee_id=emp.id,
            ))

    if body.status == OrderStatus.paid and not o.payments:
        db.add(Payment(order_id=o.id, amount=o.total_amount, payment_method=PaymentMethod.card))
        db.add(FinancialTransaction(
            finance_type=FinanceType.income,
            category=FinanceCategory.product_sale,
            amount=o.total_amount,
            payment_method="card",
            reference_id=o.id,
            description=f"Оплата замовлення №{o.id} (клієнт {o.client.email})",
            employee_id=emp.id,
        ))

    if body.status == OrderStatus.completed:
        o.client.loyalty_points += int(o.total_amount * LOYALTY_PERCENT / 100)

    log_action(db, emp, "order_status", f"Змінено статус замовлення №{o.id}: «{old.value}» → «{body.status.value}»")
    db.commit()
    return {"ok": True, "status": o.status.value}