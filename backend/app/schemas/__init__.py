from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import OrderStatus, PurchaseOrderStatus, TransactionType


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- Auth ----------
class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class EmployeeOut(ORM):
    id: int
    first_name: str
    last_name: str
    email: str
    phone: str
    is_active: bool
    hired_at: datetime
    role: str

    @classmethod
    def from_emp(cls, e):
        return cls(id=e.id, first_name=e.first_name, last_name=e.last_name, email=e.email,
                   phone=e.phone, is_active=e.is_active, hired_at=e.hired_at, role=e.role.name)


class EmployeeCreate(BaseModel):
    first_name: str = Field(min_length=1, max_length=30)
    last_name: str = Field(min_length=1, max_length=30)
    email: EmailStr
    phone: str = Field(min_length=3, max_length=15)
    password: str = Field(min_length=6, max_length=72)
    role: str  # admin | manager


class EmployeeUpdate(BaseModel):
    first_name: str | None = Field(None, max_length=30)
    last_name: str | None = Field(None, max_length=30)
    email: EmailStr | None = None
    phone: str | None = Field(None, max_length=15)
    password: str | None = Field(None, min_length=6, max_length=72)
    role: str | None = None
    is_active: bool | None = None


# ---------- Catalog ----------
class CategoryIn(BaseModel):
    name: str = Field(min_length=1, max_length=30)
    parent_id: int | None = None
    image_url: str | None = None


class CategoryOut(ORM):
    id: int
    name: str
    parent_id: int | None
    image_url: str | None
    products_count: int = 0


class CharacteristicIO(BaseModel):
    name: str = Field(max_length=40)
    value: str = Field(max_length=20)


class ProductIn(BaseModel):
    category_id: int
    sku: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=50)
    description: str | None = None
    base_price: Decimal = Field(ge=0)
    discount_price: Decimal | None = Field(None, ge=0)
    is_active: bool = True
    images: list[str] = []
    characteristics: list[CharacteristicIO] = []


class ProductOut(BaseModel):
    id: int
    category_id: int
    category_name: str
    sku: str
    name: str
    description: str | None
    base_price: Decimal
    discount_price: Decimal | None
    stock_quantity: int
    average_rating: Decimal
    reviews_count: int
    is_active: bool
    images: list[str]
    characteristics: list[CharacteristicIO]


class SupplierIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    phone: str = Field(min_length=3, max_length=15)
    is_active: bool = True


class SupplierOut(ORM):
    id: int
    name: str
    phone: str
    is_active: bool


# ---------- Clients ----------
class ClientUpdate(BaseModel):
    first_name: str | None = Field(None, max_length=30)
    last_name: str | None = Field(None, max_length=30)
    phone: str | None = Field(None, max_length=15)
    loyalty_points: int | None = Field(None, ge=0)


# ---------- Orders ----------
class OrderItemIn(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)


class OrderCreate(BaseModel):
    client_id: int
    shipping_address_id: int | None = None
    delivery_fee: Decimal = Decimal("0")
    items: list[OrderItemIn] = Field(min_length=1)


class OrderStatusIn(BaseModel):
    status: OrderStatus


# ---------- Purchases ----------
class PurchaseItemIn(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    purchase_price: Decimal = Field(ge=0)


class PurchaseCreate(BaseModel):
    supplier_id: int
    expected_delivery: date | None = None
    items: list[PurchaseItemIn] = Field(min_length=1)


class ReceiveItem(BaseModel):
    item_id: int
    received_quantity: int = Field(ge=0)


class ReceiveIn(BaseModel):
    items: list[ReceiveItem]


# ---------- Inventory ----------
class InventoryAction(BaseModel):
    product_id: int
    quantity: int
    reason: str = Field(min_length=1)
    type: TransactionType = TransactionType.write_off
