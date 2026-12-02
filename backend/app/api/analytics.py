from datetime import datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.deps import any_staff, require_roles
from app.db.session import get_db
from app.models import (
    Client, Employee, Order, OrderItem, OrderStatus, Product, PurchaseOrder, PurchaseOrderStatus,
)

router = APIRouter(tags=["analytics"])

REVENUE_STATUSES = (OrderStatus.paid, OrderStatus.shipped, OrderStatus.completed)


@router.get("/dashboard")
def dashboard(db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    today = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    month_ago = today - timedelta(days=29)

    revenue_total = db.scalar(select(func.coalesce(func.sum(Order.total_amount), 0))
                              .where(Order.status.in_(REVENUE_STATUSES))) or 0
    revenue_30 = db.scalar(select(func.coalesce(func.sum(Order.total_amount), 0))
                           .where(Order.status.in_(REVENUE_STATUSES), Order.created_at >= month_ago)) or 0

    # продажі по днях (останні 30 днів)
    by_day = {}
    for o in db.scalars(select(Order).where(Order.status.in_(REVENUE_STATUSES), Order.created_at >= month_ago)):
        k = o.created_at.date().isoformat()
        by_day[k] = by_day.get(k, 0) + float(o.total_amount)
    series = []
    for i in range(30):
        d = (month_ago + timedelta(days=i)).date().isoformat()
        series.append({"date": d, "revenue": round(by_day.get(d, 0), 2)})

    low = db.scalars(select(Product).where(Product.is_active.is_(True), Product.stock_quantity <= 5)
                     .order_by(Product.stock_quantity).limit(8)).all()
    recent = db.scalars(select(Order).order_by(Order.id.desc()).limit(6)).all()

    return {
        "cards": {
            "revenue_total": revenue_total, "revenue_30": revenue_30,
            "orders_new": db.scalar(select(func.count()).select_from(Order).where(Order.status == OrderStatus.new)),
            "orders_total": db.scalar(select(func.count()).select_from(Order)),
            "clients": db.scalar(select(func.count()).select_from(Client)),
            "products": db.scalar(select(func.count()).select_from(Product).where(Product.is_active.is_(True))),
            "low_stock": len(low),
            "purchases_pending": db.scalar(select(func.count()).select_from(PurchaseOrder)
                                           .where(PurchaseOrder.status == PurchaseOrderStatus.pending)),
        },
        "series": series,
        "low_stock": [{"id": p.id, "name": p.name, "sku": p.sku, "stock": p.stock_quantity} for p in low],
        "recent_orders": [{"id": o.id, "client": f"{o.client.first_name} {o.client.last_name}",
                           "status": o.status.value, "total": o.total_amount, "created_at": o.created_at}
                          for o in recent],
    }


@router.get("/reports/summary")
def report(db: Session = Depends(get_db), _: Employee = Depends(require_roles("admin", "accountant"))):
    """Аналітика та фінанси: продажі, популярність, залишки, прибутковість."""
    sold = db.execute(
        select(Product.id, Product.name, Product.sku, func.sum(OrderItem.quantity),
               func.sum(OrderItem.quantity * OrderItem.price_at_purchase))
        .join(OrderItem, OrderItem.product_id == Product.id).join(Order, Order.id == OrderItem.order_id)
        .where(Order.status.in_(REVENUE_STATUSES)).group_by(Product.id).order_by(func.sum(OrderItem.quantity).desc())
    ).all()
    revenue = sum(float(r[4]) for r in sold)

    # собівартість — остання закупівельна ціна товару
    last_cost = {}
    for po in db.scalars(select(PurchaseOrder).where(PurchaseOrder.status == PurchaseOrderStatus.received)
                         .order_by(PurchaseOrder.id)):
        for it in po.items:
            last_cost[it.product_id] = float(it.purchase_price)
    cogs = sum(last_cost.get(r[0], 0) * int(r[3]) for r in sold)
    purchases_total = db.scalar(select(func.coalesce(func.sum(PurchaseOrder.total_cost), 0))
                                .where(PurchaseOrder.status == PurchaseOrderStatus.received)) or 0

    stock_value = sum(float(p.base_price) * p.stock_quantity for p in db.scalars(select(Product)))
    by_status = dict(db.execute(select(Order.status, func.count()).group_by(Order.status)).all())

    return {
        "revenue": round(revenue, 2), "cogs": round(cogs, 2), "profit": round(revenue - cogs, 2),
        "purchases_total": purchases_total, "stock_value": round(stock_value, 2),
        "orders_by_status": {k.value: v for k, v in by_status.items()},
        "top_products": [{"id": r[0], "name": r[1], "sku": r[2], "qty": int(r[3]), "revenue": float(r[4])}
                         for r in sold[:10]],
        "clients_registered": db.scalar(select(func.count()).select_from(Client)),
    }
