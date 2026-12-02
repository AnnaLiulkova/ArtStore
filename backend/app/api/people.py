from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import admin_only, any_staff, log_action
from app.db.session import get_db
from app.models import Client, Employee, Order, OrderStatus, PurchaseOrder, Supplier
from app.schemas import ClientUpdate, SupplierIn, SupplierOut

router = APIRouter(tags=["people"])


# ---------------- Клієнти ----------------
@router.get("/clients")
def list_clients(q: str | None = None, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    stmt = select(Client).order_by(Client.id.desc())
    if q:
        like = f"%{q}%"
        stmt = stmt.where(Client.email.ilike(like) | Client.last_name.ilike(like) | Client.first_name.ilike(like))
    stats = {cid: (cnt, tot) for cid, cnt, tot in db.execute(
        select(Order.client_id, func.count(), func.coalesce(func.sum(Order.total_amount), 0))
        .where(Order.status != OrderStatus.cancelled).group_by(Order.client_id))}
    out = []
    for c in db.scalars(stmt):
        cnt, tot = stats.get(c.id, (0, 0))
        out.append({"id": c.id, "first_name": c.first_name, "last_name": c.last_name, "email": c.email,
                    "phone": c.phone, "loyalty_points": c.loyalty_points, "created_at": c.created_at,
                    "orders_count": cnt, "total_spent": tot})
    return out


@router.get("/clients/{cid}")
def get_client(cid: int, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    c = db.get(Client, cid)
    if not c:
        raise HTTPException(404, "Клієнта не знайдено")
    return {
        "id": c.id, "first_name": c.first_name, "last_name": c.last_name, "email": c.email, "phone": c.phone,
        "loyalty_points": c.loyalty_points, "created_at": c.created_at,
        "addresses": [{"id": a.id, "address": a.delivery_address, "is_default": a.is_default} for a in c.addresses],
        "orders": [{"id": o.id, "status": o.status.value, "total_amount": o.total_amount, "created_at": o.created_at}
                   for o in sorted(c.orders, key=lambda o: o.id, reverse=True)],
    }


@router.put("/clients/{cid}")
def update_client(cid: int, body: ClientUpdate, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    c = db.get(Client, cid)
    if not c:
        raise HTTPException(404, "Клієнта не знайдено")
    for k, v in body.model_dump(exclude_unset=True).items():
        if v is not None:
            setattr(c, k, v)
    log_action(db, emp, "client_update", f"Змінено дані клієнта #{cid} {c.first_name} {c.last_name}")
    db.commit()
    return {"ok": True}


@router.delete("/clients/{cid}", status_code=204)
def delete_client(cid: int, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    c = db.get(Client, cid)
    if not c:
        raise HTTPException(404, "Клієнта не знайдено")
    if c.orders:
        raise HTTPException(409, "У клієнта є замовлення — видалення неможливе")
    log_action(db, emp, "client_delete", f"Видалено клієнта {c.email}")
    db.delete(c)
    db.commit()


# ---------------- Постачальники ----------------
@router.get("/suppliers")
def list_suppliers(db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    stats = {sid: (cnt, tot) for sid, cnt, tot in db.execute(
        select(PurchaseOrder.supplier_id, func.count(), func.coalesce(func.sum(PurchaseOrder.total_cost), 0))
        .group_by(PurchaseOrder.supplier_id))}
    return [{"id": s.id, "name": s.name, "phone": s.phone, "is_active": s.is_active,
             "purchases_count": stats.get(s.id, (0, 0))[0], "purchases_total": stats.get(s.id, (0, 0))[1]}
            for s in db.scalars(select(Supplier).order_by(Supplier.id))]


@router.post("/suppliers", response_model=SupplierOut, status_code=201)
def create_supplier(body: SupplierIn, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    s = Supplier(**body.model_dump())
    db.add(s)
    db.flush()
    log_action(db, emp, "supplier_create", f"Додано постачальника «{s.name}»")
    db.commit()
    return s


@router.put("/suppliers/{sid}", response_model=SupplierOut)
def update_supplier(sid: int, body: SupplierIn, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    s = db.get(Supplier, sid)
    if not s:
        raise HTTPException(404, "Постачальника не знайдено")
    for k, v in body.model_dump().items():
        setattr(s, k, v)
    log_action(db, emp, "supplier_update", f"Змінено постачальника #{sid} «{s.name}»")
    db.commit()
    return s
