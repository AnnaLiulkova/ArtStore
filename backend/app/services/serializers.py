from app.models import Order, Product, PurchaseOrder
from app.schemas import CharacteristicIO, ProductOut


def product_out(p: Product) -> ProductOut:
    return ProductOut(
        id=p.id, category_id=p.category_id, category_name=p.category.name, sku=p.sku, name=p.name,
        description=p.description, base_price=p.base_price, discount_price=p.discount_price,
        stock_quantity=p.stock_quantity, average_rating=p.average_rating, reviews_count=p.reviews_count,
        is_active=p.is_active, images=[i.image_url for i in p.images],
        characteristics=[CharacteristicIO(name=c.name, value=c.value) for c in p.characteristics],
    )


def order_out(o: Order, full: bool = False) -> dict:
    data = {
        "id": o.id, "status": o.status.value, "created_at": o.created_at,
        "client_id": o.client_id, "client_name": f"{o.client.first_name} {o.client.last_name}",
        "subtotal": o.subtotal, "delivery_fee": o.delivery_fee, "total_amount": o.total_amount,
        "items_count": sum(i.quantity for i in o.items),
        "paid": sum((p.amount for p in o.payments), 0),
    }
    if full:
        data.update({
            "client_email": o.client.email, "client_phone": o.client.phone,
            "address": o.shipping_address.delivery_address if o.shipping_address else None,
            "items": [{
                "id": i.id, "product_id": i.product_id, "product_name": i.product.name, "sku": i.product.sku,
                "quantity": i.quantity, "price": i.price_at_purchase, "stock": i.product.stock_quantity,
            } for i in o.items],
            "payments": [{"id": p.id, "amount": p.amount, "method": p.payment_method.value,
                          "date": p.transaction_date} for p in o.payments],
        })
    return data


def purchase_out(po: PurchaseOrder, full: bool = False) -> dict:
    data = {
        "id": po.id, "supplier_id": po.supplier_id, "supplier_name": po.supplier.name,
        "status": po.status.value, "total_cost": po.total_cost,
        "paid_amount": po.paid_amount,
        "debt": max(0, po.total_cost - po.paid_amount) if po.status.value == "received" else 0,
        "order_date": po.order_date,
        "expected_delivery": po.expected_delivery,
        "employee": f"{po.employee.first_name} {po.employee.last_name}",
        "items_count": len(po.items),
    }
    if full:
        data["items"] = [{
            "id": i.id, "product_id": i.product_id, "product_name": i.product.name, "sku": i.product.sku,
            "quantity": i.quantity, "purchase_price": i.purchase_price,
            "received_quantity": i.received_quantity, "stock": i.product.stock_quantity,
        } for i in po.items]
    return data
