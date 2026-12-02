import secrets
from datetime import datetime, timedelta
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import any_staff, current_client, log_action
from app.core.security import create_token, hash_password, verify_password
from app.db.session import get_db
from app.models import (
    Category, CertificateStatus, Client, ClientAddress, Employee, FinanceCategory,
    FinanceType, FinancialTransaction, GiftCertificate, Order, OrderItem, OrderStatus,
    Payment, PaymentMethod, Product, Review, TransactionType,
)
from app.services.inventory import StockError, change_stock
from app.services.serializers import product_out
from pydantic import field_validator

router = APIRouter(prefix="/shop", tags=["shop"])
BONUS_EARN_PERCENT = Decimal("5")

ALLOWED_CERTIFICATE_AMOUNTS = {Decimal("500"), Decimal("1500"), Decimal("3000")}


class BuyCertificateIn(BaseModel):
    amount: Decimal
    recipient_name: str | None = Field(default=None, max_length=100)
    payment_method: str = "card"

    @field_validator("amount")
    @classmethod
    def validate_fixed_amount(cls, v: Decimal) -> Decimal:
        if v not in ALLOWED_CERTIFICATE_AMOUNTS:
            raise ValueError("Доступні лише фіксовані номінали: 500, 1500 або 3000 грн")
        return v


@router.post("/certificates/buy", status_code=201)
def buy_certificate(body: BuyCertificateIn, db: Session = Depends(get_db), client: Client = Depends(current_client)):
    code = f"GIFT-{secrets.token_hex(3).upper()}"
    while db.scalar(select(GiftCertificate.id).where(GiftCertificate.code == code)):
        code = f"GIFT-{secrets.token_hex(3).upper()}"

    label = body.recipient_name.strip() if body.recipient_name else "На пред'явника"

    cert = GiftCertificate(
        code=code,
        balance=body.amount,
        recipient_email=label,  # зберігаємо ім'я/підпис замість email
        client_id=client.id,
        status=CertificateStatus.active,
        expires_at=datetime.utcnow() + timedelta(days=365),
    )
    db.add(cert)
    db.add(FinancialTransaction(
        finance_type=FinanceType.income,
        category=FinanceCategory.other,
        amount=body.amount,
        payment_method=body.payment_method,
        description=f"Продаж сертифіката {code} ({label}, покупець {client.email})",
    ))
    db.commit()
    db.refresh(cert)
    return {
        "id": cert.id,
        "code": cert.code,
        "balance": float(cert.balance),
        "recipient_name": label,
        "expires_at": cert.expires_at,
    }

# ---------- Схеми ----------
class ClientRegisterIn(BaseModel):
    first_name: str = Field(min_length=2, max_length=30)
    last_name: str = Field(min_length=2, max_length=30)
    phone: str = Field(min_length=7, max_length=15)
    email: EmailStr
    password: str = Field(min_length=6, max_length=72)


class ClientLoginIn(BaseModel):
    email: EmailStr
    password: str


class CartItemIn(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)


class ClientOrderIn(BaseModel):
    address: str = Field(min_length=5)
    payment_method: str = "cash"  # "card" | "cash"
    delivery_fee: Decimal = Decimal("60.00")
    use_bonus: int = Field(default=0, ge=0)
    certificate_code: str | None = None
    items: list[CartItemIn] = Field(min_length=1)


class ReviewIn(BaseModel):
    rating: int = Field(ge=1, le=5)
    comment: str = Field(min_length=2, max_length=500)


class BuyCertificateIn(BaseModel):
    amount: Decimal
    recipient_email: EmailStr
    recipient_name: str | None = Field(default=None, max_length=100)
    payment_method: str = "card"

    @field_validator("amount")
    @classmethod
    def validate_fixed_amount(cls, v: Decimal) -> Decimal:
        if v not in ALLOWED_CERTIFICATE_AMOUNTS:
            raise ValueError("Доступні лише фіксовані номінали сертифікатів: 500, 1500 або 3000 грн")
        return v


def _client_dict(c: Client) -> dict:
    return {
        "id": c.id,
        "first_name": c.first_name,
        "last_name": c.last_name,
        "email": c.email,
        "phone": c.phone,
        "loyalty_points": c.loyalty_points,
    }


def _product_shop_dict(p: Product) -> dict:
    base = product_out(p).model_dump()
    eff_price = p.discount_price if p.discount_price is not None else p.base_price
    earned = int((eff_price * BONUS_EARN_PERCENT / Decimal("100")).to_integral_value())
    base["bonus_points"] = max(1, earned) if eff_price > 0 else 0
    return base


# ---------- Авторизація клієнта ----------
@router.post("/register", status_code=201)
def register_client(body: ClientRegisterIn, db: Session = Depends(get_db)):
    email = body.email.strip().lower()
    if db.scalar(select(Client).where(Client.email == email)):
        raise HTTPException(409, "Користувач з таким email вже існує")

    client = Client(
        first_name=body.first_name.strip(),
        last_name=body.last_name.strip(),
        phone=body.phone.strip(),
        email=email,
        password_hash=hash_password(body.password),
    )
    db.add(client)
    db.commit()
    db.refresh(client)
    return {"access_token": create_token(client.id, "client"), "client": _client_dict(client)}


@router.post("/login")
def login_client(body: ClientLoginIn, db: Session = Depends(get_db)):
    client = db.scalar(select(Client).where(Client.email == body.email.strip().lower()))
    if not client or not verify_password(body.password, client.password_hash):
        raise HTTPException(401, "Невірний email або пароль")
    return {"access_token": create_token(client.id, "client"), "client": _client_dict(client)}


@router.get("/me")
def client_me(client: Client = Depends(current_client)):
    return _client_dict(client)


@router.get("/addresses")
def client_addresses(client: Client = Depends(current_client)):
    return [
        {"id": a.id, "delivery_address": a.delivery_address, "is_default": a.is_default}
        for a in sorted(client.addresses, key=lambda x: (not x.is_default, x.id))
    ]


# ---------- Подарункові сертифікати ----------
@router.get("/certificates/{code}")
def check_certificate(code: str, db: Session = Depends(get_db)):
    cert = db.scalar(select(GiftCertificate).where(GiftCertificate.code == code.strip().upper()))
    if not cert or cert.status != CertificateStatus.active or cert.balance <= 0:
        raise HTTPException(404, "Сертифікат недійсний або вже використаний")
    if cert.expires_at and cert.expires_at < datetime.utcnow():
        raise HTTPException(400, "Термін дії сертифіката минув")
    return {
        "code": cert.code,
        "balance": float(cert.balance),
        "recipient_email": cert.recipient_email,
    }


@router.post("/certificates/buy", status_code=201)
def buy_certificate(body: BuyCertificateIn, db: Session = Depends(get_db), client: Client = Depends(current_client)):
    """Оформлення подарункового сертифіката на email отримувача."""
    code = f"GIFT-{secrets.token_hex(3).upper()}"
    while db.scalar(select(GiftCertificate.id).where(GiftCertificate.code == code)):
        code = f"GIFT-{secrets.token_hex(3).upper()}"

    cert = GiftCertificate(
        code=code,
        balance=body.amount,
        recipient_email=body.recipient_email.strip().lower(),
        client_id=client.id,
        status=CertificateStatus.active,
        expires_at=datetime.utcnow() + timedelta(days=365),
    )
    db.add(cert)
    db.add(FinancialTransaction(
        finance_type=FinanceType.income,
        category=FinanceCategory.other,
        amount=body.amount,
        payment_method=body.payment_method,
        description=f"Продаж сертифіката {code} для {cert.recipient_email} ({body.recipient_name or client.email})",
    ))
    db.commit()
    db.refresh(cert)
    return {
        "id": cert.id,
        "code": cert.code,
        "balance": float(cert.balance),
        "recipient_email": cert.recipient_email,
        "recipient_name": body.recipient_name,
        "expires_at": cert.expires_at,
    }


@router.get("/certificates")
def list_certificates_for_staff(db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    """Перегляд сертифікатів та їх використання працівниками."""
    certs = db.scalars(select(GiftCertificate).order_by(GiftCertificate.id.desc())).all()
    payments = db.scalars(
        select(Payment).options(selectinload(Payment.order).selectinload(Order.client))
        .where(Payment.certificate_id.is_not(None))
    ).all()

    usage_by_cert: dict[int, list[dict]] = {}
    for p in payments:
        if p.certificate_id:
            usage_by_cert.setdefault(p.certificate_id, []).append({
                "order_id": p.order_id,
                "amount": float(p.amount),
                "client": f"{p.order.client.first_name} {p.order.client.last_name}",
                "date": p.transaction_date,
            })

    return [
        {
            "id": c.id,
            "code": c.code,
            "balance": float(c.balance),
            "recipient_email": c.recipient_email,
            "status": c.status.value,
            "expires_at": c.expires_at,
            "usages": usage_by_cert.get(c.id, []),
        }
        for c in certs
    ]


# ---------- Вітрина та Каталог ----------
@router.get("/home")
def home(db: Session = Depends(get_db)):
    active = Product.is_active.is_(True)
    in_stock = Product.stock_quantity > 0
    opts = (selectinload(Product.images), selectinload(Product.characteristics), selectinload(Product.category))

    products = db.scalars(select(Product).options(*opts).where(active, in_stock).order_by(Product.id.desc()).limit(8)).all()
    discounted = db.scalars(select(Product).options(*opts).where(active, in_stock, Product.discount_price.is_not(None)).limit(8)).all()
    popular = db.scalars(select(Product).options(*opts).where(active, in_stock).order_by(Product.average_rating.desc(), Product.reviews_count.desc()).limit(8)).all()
    cats = db.scalars(select(Category).options(selectinload(Category.children)).where(Category.parent_id.is_(None)).order_by(Category.name)).all()

    # Підберемо прев'ю-фото для категорій (з товарів категорії або підкатегорій)
    all_cat_ids = [c.id for c in cats] + [ch.id for c in cats for ch in c.children]
    sample_prods = db.scalars(
        select(Product).options(selectinload(Product.images)).where(Product.is_active.is_(True), Product.category_id.in_(all_cat_ids))
    ).all()
    cat_to_parent = {c.id: c.id for c in cats}
    for c in cats:
        for ch in c.children:
            cat_to_parent[ch.id] = c.id

    cat_img: dict[int, str] = {}
    for sp in sample_prods:
        pid = cat_to_parent.get(sp.category_id)
        if pid and pid not in cat_img and sp.images:
            cat_img[pid] = sp.images[0].image_url

    return {
        "store_name": "ArtStore",
        "categories": [
            {
                "id": c.id,
                "name": c.name,
                "image_url": c.image_url or cat_img.get(c.id),
                "children": [{"id": ch.id, "name": ch.name} for ch in c.children],
            }
            for c in cats
        ],
        "new_arrivals": [_product_shop_dict(p) for p in products],
        "discounts": [_product_shop_dict(p) for p in discounted],
        "popular": [_product_shop_dict(p) for p in popular],
    }


@router.get("/products")
def shop_products(
    q: str | None = None,
    category_id: int | None = None,
    price_min: Decimal | None = None,
    price_max: Decimal | None = None,
    in_stock: bool = False,
    out_of_stock: bool = False,
    only_discount: bool = False,
    sort: str = "popular",
    db: Session = Depends(get_db),
):
    stmt = (
        select(Product)
        .options(selectinload(Product.images), selectinload(Product.characteristics), selectinload(Product.category))
        .where(Product.is_active.is_(True))
    )
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Product.name.ilike(like), Product.sku.ilike(like)))
    if category_id:
        child_ids = db.scalars(select(Category.id).where(Category.parent_id == category_id)).all()
        stmt = stmt.where(Product.category_id.in_([category_id, *child_ids]))

    eff_price = func.coalesce(Product.discount_price, Product.base_price)
    if price_min is not None:
        stmt = stmt.where(eff_price >= price_min)
    if price_max is not None:
        stmt = stmt.where(eff_price <= price_max)
    if in_stock and not out_of_stock:
        stmt = stmt.where(Product.stock_quantity > 0)
    elif out_of_stock and not in_stock:
        stmt = stmt.where(Product.stock_quantity == 0)
    if only_discount:
        stmt = stmt.where(Product.discount_price.is_not(None))

    if sort == "price_asc":
        stmt = stmt.order_by(eff_price.asc())
    elif sort == "price_desc":
        stmt = stmt.order_by(eff_price.desc())
    elif sort == "newest":
        stmt = stmt.order_by(Product.id.desc())
    else:
        stmt = stmt.order_by(Product.average_rating.desc(), Product.reviews_count.desc(), Product.id.desc())

    return [_product_shop_dict(p) for p in db.scalars(stmt)]


@router.get("/products/{pid}")
def shop_product_detail(pid: int, db: Session = Depends(get_db)):
    p = db.scalar(
        select(Product)
        .options(selectinload(Product.images), selectinload(Product.characteristics),
                 selectinload(Product.category), selectinload(Product.reviews))
        .where(Product.id == pid, Product.is_active.is_(True))
    )
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    data = _product_shop_dict(p)
    data["reviews"] = [
        {"id": r.id, "client": f"{r.client.first_name} {r.client.last_name}",
         "rating": r.rating, "comment": r.comment, "created_at": r.created_at}
        for r in sorted(p.reviews, key=lambda x: x.id, reverse=True)
    ]
    return data


@router.post("/products/{pid}/reviews", status_code=201)
def add_review(pid: int, body: ReviewIn, db: Session = Depends(get_db), client: Client = Depends(current_client)):
    p = db.get(Product, pid)
    if not p or not p.is_active:
        raise HTTPException(404, "Товар не знайдено")

    bought = db.scalar(
        select(OrderItem.id)
        .join(Order, Order.id == OrderItem.order_id)
        .where(Order.client_id == client.id, OrderItem.product_id == pid, Order.status != OrderStatus.cancelled)
    )
    if not bought:
        raise HTTPException(403, "Залишити відгук можуть лише покупці, які замовляли цей товар")

    if db.scalar(select(Review.id).where(Review.client_id == client.id, Review.product_id == pid)):
        raise HTTPException(409, "Ви вже залишали відгук на цей товар")

    db.add(Review(product_id=pid, client_id=client.id, rating=body.rating, comment=body.comment.strip()))
    db.flush()

    ratings = [r.rating for r in p.reviews]
    p.reviews_count = len(ratings)
    p.average_rating = Decimal(str(round(sum(ratings) / len(ratings), 2)))
    db.commit()
    return {"ok": True}


# ---------- Замовлення клієнта ----------
@router.post("/orders", status_code=201)
def place_client_order(body: ClientOrderIn, db: Session = Depends(get_db), client: Client = Depends(current_client)):
    addr_text = body.address.strip()
    addr = db.scalar(
        select(ClientAddress).where(ClientAddress.client_id == client.id, ClientAddress.delivery_address == addr_text)
    )
    if not addr:
        addr = ClientAddress(client_id=client.id, delivery_address=addr_text, is_default=not bool(client.addresses))
        db.add(addr)
        db.flush()

    order = Order(
        client_id=client.id,
        shipping_address_id=addr.id,
        status=OrderStatus.new,
        delivery_fee=body.delivery_fee,
        subtotal=Decimal(0),
        total_amount=Decimal(0),
    )
    db.add(order)

    subtotal = Decimal(0)
    try:
        for it in body.items:
            p = db.get(Product, it.product_id)
            if not p or not p.is_active:
                raise HTTPException(400, f"Товар #{it.product_id} недоступний")
            price = p.discount_price or p.base_price
            change_stock(db, p, -it.quantity, TransactionType.sale, None, f"Замовлення клієнта {client.email}")
            order.items.append(OrderItem(product_id=p.id, quantity=it.quantity, price_at_purchase=price))
            subtotal += price * it.quantity
    except StockError as e:
        db.rollback()
        raise HTTPException(409, str(e))

    bonus_discount = Decimal(min(body.use_bonus, client.loyalty_points, int(subtotal)))
    client.loyalty_points -= int(bonus_discount)

    cert_used = Decimal(0)
    cert_obj = None
    if body.certificate_code:
        cert_obj = db.scalar(select(GiftCertificate).where(GiftCertificate.code == body.certificate_code.strip().upper()))
        if not cert_obj or cert_obj.status != CertificateStatus.active or cert_obj.balance <= 0:
            db.rollback()
            raise HTTPException(400, "Подарунковий сертифікат недійсний")
        max_cert = max(Decimal(0), subtotal + body.delivery_fee - bonus_discount)
        cert_used = min(cert_obj.balance, max_cert)
        cert_obj.balance -= cert_used
        if cert_obj.balance == 0:
            cert_obj.status = CertificateStatus.used

    final_total = max(Decimal(0), subtotal + body.delivery_fee - bonus_discount - cert_used)
    order.subtotal = subtotal
    order.total_amount = final_total
    db.flush()

    if cert_used > 0 and cert_obj:
        db.add(Payment(order_id=order.id, amount=cert_used, payment_method=PaymentMethod.certificate, certificate_id=cert_obj.id))

    if body.payment_method == "card" or final_total == 0:
        order.status = OrderStatus.paid
        if final_total > 0:
            db.add(Payment(order_id=order.id, amount=final_total, payment_method=PaymentMethod.card))
            db.add(FinancialTransaction(
                finance_type=FinanceType.income,
                category=FinanceCategory.product_sale,
                amount=final_total,
                payment_method="card",
                reference_id=order.id,
                description=f"Онлайн-оплата замовлення №{order.id} (клієнт {client.email})",
            ))

    db.commit()
    return {"id": order.id, "status": order.status.value, "total_amount": float(final_total)}


@router.get("/my-orders")
def my_orders(db: Session = Depends(get_db), client: Client = Depends(current_client)):
    orders = db.scalars(
        select(Order)
        .options(
            selectinload(Order.items).selectinload(OrderItem.product),
            selectinload(Order.payments),
            selectinload(Order.shipping_address),
        )
        .where(Order.client_id == client.id)
        .order_by(Order.id.desc())
    ).all()

    certs = {c.id: c.code for c in db.scalars(select(GiftCertificate)).all()}

    out = []
    for o in orders:
        cert_payments = [p for p in o.payments if p.payment_method == PaymentMethod.certificate]
        cert_used_amount = float(sum((p.amount for p in cert_payments), Decimal(0)))
        cert_codes = [certs[p.certificate_id] for p in cert_payments if p.certificate_id and p.certificate_id in certs]
        paid_sum = float(sum((p.amount for p in o.payments), Decimal(0)))
        items_sum = float(o.subtotal) + float(o.delivery_fee)
        bonus_used = max(0.0, round(items_sum - paid_sum - float(o.total_amount), 2))

        methods = []
        if any(p.payment_method == PaymentMethod.card for p in o.payments):
            methods.append("Картка онлайн")
        if cert_used_amount > 0:
            methods.append("Сертифікат")
        if not methods:
            methods.append("При отриманні")

        out.append({
            "id": o.id,
            "status": o.status.value,
            "created_at": o.created_at,
            "address": o.shipping_address.delivery_address if o.shipping_address else "Не вказано",
            "payment_method_label": " + ".join(methods),
            "subtotal": float(o.subtotal),
            "delivery_fee": float(o.delivery_fee),
            "bonus_used": bonus_used,
            "certificate_used": cert_used_amount,
            "certificate_codes": cert_codes,
            "total_amount": float(o.total_amount),
            "paid": paid_sum,
            "items": [
                {"id": i.id, "product_id": i.product_id, "name": i.product.name,
                 "quantity": i.quantity, "price": float(i.price_at_purchase)}
                for i in o.items
            ],
        })
    return out