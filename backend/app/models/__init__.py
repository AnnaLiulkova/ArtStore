import enum
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean, Date, DateTime, Enum, ForeignKey, Integer, Numeric, String, Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base


def now() -> datetime:
    return datetime.utcnow()


# ---------- Enums ----------
class OrderStatus(str, enum.Enum):
    new = "new"
    confirmed = "confirmed"
    paid = "paid"
    shipped = "shipped"
    completed = "completed"
    cancelled = "cancelled"


class PaymentMethod(str, enum.Enum):
    card = "card"
    cash = "cash"
    certificate = "certificate"


class TransactionType(str, enum.Enum):
    purchase = "purchase"      # надходження від постачальника
    sale = "sale"              # продаж / резерв під замовлення
    write_off = "write_off"    # списання
    return_ = "return"         # повернення
    adjustment = "adjustment"  # ручне коригування


class PurchaseOrderStatus(str, enum.Enum):
    pending = "pending"
    received = "received"
    cancelled = "cancelled"


class CertificateStatus(str, enum.Enum):
    active = "active"
    used = "used"
    expired = "expired"


# ---------- Персонал ----------
class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(10), unique=True)
    employees: Mapped[list["Employee"]] = relationship(back_populates="role")


class Employee(Base):
    __tablename__ = "employees"
    id: Mapped[int] = mapped_column(primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id"))
    first_name: Mapped[str] = mapped_column(String(30))
    last_name: Mapped[str] = mapped_column(String(30))
    email: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    # bcrypt-хеш = 60 символів; у схемі було 65 — залишаємо з запасом
    password_hash: Mapped[str] = mapped_column(String(100))
    phone: Mapped[str] = mapped_column(String(15))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    hired_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    role: Mapped[Role] = relationship(back_populates="employees")
    logs: Mapped[list["SystemLog"]] = relationship(back_populates="employee")


class SystemLog(Base):
    __tablename__ = "system_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    action: Mapped[str] = mapped_column(String(50))
    description: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    employee: Mapped[Employee] = relationship(back_populates="logs")


# ---------- Клієнти ----------
class Client(Base):
    __tablename__ = "clients"
    id: Mapped[int] = mapped_column(primary_key=True)
    first_name: Mapped[str] = mapped_column(String(30))
    last_name: Mapped[str] = mapped_column(String(30))
    email: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(100))
    phone: Mapped[str] = mapped_column(String(15))
    loyalty_points: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    addresses: Mapped[list["ClientAddress"]] = relationship(back_populates="client", cascade="all, delete-orphan")
    orders: Mapped[list["Order"]] = relationship(back_populates="client")


class ClientAddress(Base):
    __tablename__ = "client_addresses"
    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"))
    delivery_address: Mapped[str] = mapped_column(Text)
    is_default: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    client: Mapped[Client] = relationship(back_populates="addresses")


# ---------- Каталог ----------
class Category(Base):
    __tablename__ = "categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("categories.id"), nullable=True)
    name: Mapped[str] = mapped_column(String(30))
    image_url: Mapped[str | None] = mapped_column(String(255), nullable=True)

    parent: Mapped["Category | None"] = relationship(remote_side="Category.id", back_populates="children")
    children: Mapped[list["Category"]] = relationship(back_populates="parent")
    products: Mapped[list["Product"]] = relationship(back_populates="category")


class Product(Base):
    __tablename__ = "products"
    id: Mapped[int] = mapped_column(primary_key=True)
    category_id: Mapped[int] = mapped_column(ForeignKey("categories.id"))
    sku: Mapped[str] = mapped_column(String(30), unique=True)
    name: Mapped[str] = mapped_column(String(50))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    base_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    discount_price: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    stock_quantity: Mapped[int] = mapped_column(Integer, default=0)
    average_rating: Mapped[Decimal] = mapped_column(Numeric(3, 2), default=0)
    reviews_count: Mapped[int] = mapped_column(Integer, default=0)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    category: Mapped[Category] = relationship(back_populates="products")
    images: Mapped[list["ProductImage"]] = relationship(back_populates="product", cascade="all, delete-orphan")
    characteristics: Mapped[list["ProductCharacteristic"]] = relationship(back_populates="product", cascade="all, delete-orphan")
    reviews: Mapped[list["Review"]] = relationship(back_populates="product", cascade="all, delete-orphan")


class ProductImage(Base):
    __tablename__ = "product_images"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    image_url: Mapped[str] = mapped_column(String(255))
    product: Mapped[Product] = relationship(back_populates="images")


class ProductCharacteristic(Base):
    __tablename__ = "product_characteristics"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    name: Mapped[str] = mapped_column(String(40))
    value: Mapped[str] = mapped_column(String(20))
    product: Mapped[Product] = relationship(back_populates="characteristics")


class Review(Base):
    __tablename__ = "reviews"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"))
    rating: Mapped[int] = mapped_column(Integer)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    product: Mapped[Product] = relationship(back_populates="reviews")
    client: Mapped[Client] = relationship()


class Wishlist(Base):
    __tablename__ = "wishlist"
    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)


# ---------- Замовлення та оплата ----------
class GiftCertificate(Base):
    __tablename__ = "gift_certificates"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(15), unique=True)
    balance: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    recipient_email: Mapped[str | None] = mapped_column(String(100), nullable=True)
    client_id: Mapped[int | None] = mapped_column(ForeignKey("clients.id"), nullable=True)
    status: Mapped[CertificateStatus] = mapped_column(Enum(CertificateStatus), default=CertificateStatus.active)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Order(Base):
    __tablename__ = "orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    client_id: Mapped[int] = mapped_column(ForeignKey("clients.id"))
    shipping_address_id: Mapped[int | None] = mapped_column(ForeignKey("client_addresses.id"), nullable=True)
    status: Mapped[OrderStatus] = mapped_column(Enum(OrderStatus), default=OrderStatus.new)
    subtotal: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    delivery_fee: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    client: Mapped[Client] = relationship(back_populates="orders")
    shipping_address: Mapped[ClientAddress | None] = relationship()
    items: Mapped[list["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")
    payments: Mapped[list["Payment"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    price_at_purchase: Mapped[Decimal] = mapped_column(Numeric(10, 2))

    order: Mapped[Order] = relationship(back_populates="items")
    product: Mapped[Product] = relationship()


class Payment(Base):
    __tablename__ = "payments"
    id: Mapped[int] = mapped_column(primary_key=True)
    order_id: Mapped[int] = mapped_column(ForeignKey("orders.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    payment_method: Mapped[PaymentMethod] = mapped_column(Enum(PaymentMethod))
    certificate_id: Mapped[int | None] = mapped_column(ForeignKey("gift_certificates.id"), nullable=True)
    transaction_date: Mapped[datetime] = mapped_column(DateTime, default=now)

    order: Mapped[Order] = relationship(back_populates="payments")


# ---------- Постачальники та закупівлі ----------
class Supplier(Base):
    __tablename__ = "suppliers"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(40))
    phone: Mapped[str] = mapped_column(String(15))
    # додано поза схемою: «деактивація» постачальника зі скріна вимог
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class PurchaseOrder(Base):
    __tablename__ = "purchase_orders"
    id: Mapped[int] = mapped_column(primary_key=True)
    supplier_id: Mapped[int] = mapped_column(ForeignKey("suppliers.id"))
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    status: Mapped[PurchaseOrderStatus] = mapped_column(Enum(PurchaseOrderStatus), default=PurchaseOrderStatus.pending)
    total_cost: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=0)  # <--- додати сюди
    order_date: Mapped[datetime] = mapped_column(DateTime, default=now)
    expected_delivery: Mapped[date | None] = mapped_column(Date, nullable=True)

    supplier: Mapped[Supplier] = relationship()
    employee: Mapped[Employee] = relationship()
    items: Mapped[list["PurchaseOrderItem"]] = relationship(back_populates="purchase_order", cascade="all, delete-orphan")

class PurchaseOrderItem(Base):
    __tablename__ = "purchase_order_items"
    id: Mapped[int] = mapped_column(primary_key=True)
    purchase_order_id: Mapped[int] = mapped_column(ForeignKey("purchase_orders.id"))
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    quantity: Mapped[int] = mapped_column(Integer)
    purchase_price: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    received_quantity: Mapped[int] = mapped_column(Integer, default=0)

    purchase_order: Mapped[PurchaseOrder] = relationship(back_populates="items")
    product: Mapped[Product] = relationship()

class InventoryTransaction(Base):
    __tablename__ = "inventory_transactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"))
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    transaction_type: Mapped[TransactionType] = mapped_column(Enum(TransactionType))
    quantity: Mapped[int] = mapped_column(Integer)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    product: Mapped[Product] = relationship()
    employee: Mapped[Employee | None] = relationship()

# ---------- Фінанси та Бухгалтерія ----------
class FinanceType(str, enum.Enum):
    income = "income"    # надходження
    expense = "expense"  # витрата


class FinanceCategory(str, enum.Enum):
    product_sale = "product_sale"  # продаж товарів (+)
    procurement = "procurement"    # закупівля у постачальників (-)
    salary = "salary"              # зарплата персоналу (-)
    taxes = "taxes"                # податки (-)
    rent = "rent"                  # оренда приміщення (-)
    utilities = "utilities"        # комунальні послуги (-)
    marketing = "marketing"        # маркетинг / реклама (-)
    refund = "refund"              # повернення коштів клієнту (-)
    other = "other"                # інші витрати (-)


class FinancialTransaction(Base):
    __tablename__ = "financial_transactions"
    id: Mapped[int] = mapped_column(primary_key=True)
    finance_type: Mapped[FinanceType] = mapped_column(Enum(FinanceType))
    category: Mapped[FinanceCategory] = mapped_column(Enum(FinanceCategory))
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    payment_method: Mapped[str] = mapped_column(String(20), default="card")  # card, cash, iban
    reference_id: Mapped[int | None] = mapped_column(Integer, nullable=True) # ID замовлення / закупівлі / ЗП
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    employee_id: Mapped[int | None] = mapped_column(ForeignKey("employees.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=now)

    employee: Mapped[Employee | None] = relationship()


class WorkSchedule(Base):
    __tablename__ = "work_schedules"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    work_date: Mapped[date] = mapped_column(Date)
    day_type: Mapped[str] = mapped_column(String(15), default="work")  # work | vacation | sick
    hours_worked: Mapped[Decimal] = mapped_column(Numeric(4, 2))
    hourly_rate: Mapped[Decimal] = mapped_column(Numeric(10, 2))

    employee: Mapped[Employee] = relationship()


class Payroll(Base):
    """Зарплатна відомість."""
    __tablename__ = "payrolls"
    id: Mapped[int] = mapped_column(primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    period_start: Mapped[date] = mapped_column(Date)
    period_end: Mapped[date] = mapped_column(Date)
    base_salary: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    bonus: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    tax_deduction: Mapped[Decimal] = mapped_column(Numeric(10, 2), default=0)
    net_salary: Mapped[Decimal] = mapped_column(Numeric(10, 2))
    is_paid: Mapped[bool] = mapped_column(Boolean, default=False)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

    employee: Mapped[Employee] = relationship()
    
