from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import admin_only, any_staff, log_action
from app.db.session import get_db
from app.models import Category, Employee, Product, ProductCharacteristic, ProductImage
from app.schemas import CategoryIn, CategoryOut, ProductIn, ProductOut
from app.services.serializers import product_out

router = APIRouter(tags=["catalog"])


# ---------------- Категорії ----------------
@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    counts = dict(db.execute(select(Product.category_id, func.count()).group_by(Product.category_id)).all())
    return [CategoryOut(id=c.id, name=c.name, parent_id=c.parent_id, image_url=c.image_url,
                        products_count=counts.get(c.id, 0))
            for c in db.scalars(select(Category).order_by(Category.name))]


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(body: CategoryIn, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    if body.parent_id and not db.get(Category, body.parent_id):
        raise HTTPException(400, "Батьківську категорію не знайдено")
    c = Category(**body.model_dump())
    db.add(c)
    log_action(db, emp, "category_create", f"Створено категорію «{c.name}»")
    db.commit()
    return CategoryOut(id=c.id, name=c.name, parent_id=c.parent_id, image_url=c.image_url)


@router.put("/categories/{cid}", response_model=CategoryOut)
def update_category(cid: int, body: CategoryIn, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    c = db.get(Category, cid)
    if not c:
        raise HTTPException(404, "Категорію не знайдено")
    if body.parent_id == cid:
        raise HTTPException(400, "Категорія не може бути батьківською для себе")
    for k, v in body.model_dump().items():
        setattr(c, k, v)
    log_action(db, emp, "category_update", f"Змінено категорію #{cid} «{c.name}»")
    db.commit()
    return CategoryOut(id=c.id, name=c.name, parent_id=c.parent_id, image_url=c.image_url)


@router.delete("/categories/{cid}", status_code=204)
def delete_category(cid: int, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    c = db.get(Category, cid)
    if not c:
        raise HTTPException(404, "Категорію не знайдено")
    if c.children or c.products:
        raise HTTPException(409, "Не можна видалити категорію з товарами або підкатегоріями")
    log_action(db, emp, "category_delete", f"Видалено категорію «{c.name}»")
    db.delete(c)
    db.commit()


# ---------------- Товари ----------------
def _apply(p: Product, body: ProductIn):
    p.category_id, p.sku, p.name = body.category_id, body.sku.strip(), body.name.strip()
    p.description, p.base_price, p.discount_price = body.description, body.base_price, body.discount_price
    p.is_active = body.is_active
    p.images = [ProductImage(image_url=u) for u in body.images if u.strip()]
    p.characteristics = [ProductCharacteristic(name=c.name, value=c.value) for c in body.characteristics]


def _validate(db: Session, body: ProductIn, pid: int | None = None):
    if not db.get(Category, body.category_id):
        raise HTTPException(400, "Категорію не знайдено")
    if body.discount_price is not None and body.discount_price >= body.base_price:
        raise HTTPException(400, "Ціна зі знижкою має бути меншою за базову")
    dup = db.scalar(select(Product).where(Product.sku == body.sku.strip()))
    if dup and dup.id != pid:
        raise HTTPException(409, "Товар з таким SKU вже існує")


@router.get("/products", response_model=list[ProductOut])
def list_products(
    q: str | None = None, category_id: int | None = None, only_low: bool = False,
    active: bool | None = None, limit: int = Query(200, le=500),
    db: Session = Depends(get_db), _: Employee = Depends(any_staff),
):
    stmt = select(Product).options(selectinload(Product.images), selectinload(Product.characteristics),
                                   selectinload(Product.category)).order_by(Product.id.desc()).limit(limit)
    if q:
        like = f"%{q}%"
        stmt = stmt.where(or_(Product.name.ilike(like), Product.sku.ilike(like)))
    if category_id:
        stmt = stmt.where(Product.category_id == category_id)
    if only_low:
        stmt = stmt.where(Product.stock_quantity <= 5)
    if active is not None:
        stmt = stmt.where(Product.is_active == active)
    return [product_out(p) for p in db.scalars(stmt)]


@router.get("/products/{pid}", response_model=ProductOut)
def get_product(pid: int, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    return product_out(p)


@router.post("/products", response_model=ProductOut, status_code=201)
def create_product(body: ProductIn, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    _validate(db, body)
    p = Product(stock_quantity=0)
    _apply(p, body)
    db.add(p)
    db.flush()
    log_action(db, emp, "product_create", f"Створено товар {p.sku} «{p.name}»")
    db.commit()
    return product_out(p)


@router.put("/products/{pid}", response_model=ProductOut)
def update_product(pid: int, body: ProductIn, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    _validate(db, body, pid)
    old = p.discount_price or p.base_price
    _apply(p, body)
    new = p.discount_price or p.base_price
    msg = f"Змінено товар {p.sku} «{p.name}»"
    if old != new:
        msg += f": ціна {old} грн → {new} грн"
    log_action(db, emp, "product_update", msg)
    db.commit()
    return product_out(p)


@router.patch("/products/{pid}/active", response_model=ProductOut)
def toggle_product(pid: int, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    p.is_active = not p.is_active
    log_action(db, emp, "product_toggle", f"Товар {p.sku} {'активовано' if p.is_active else 'деактивовано'}")
    db.commit()
    return product_out(p)


@router.delete("/products/{pid}", status_code=204)
def delete_product(pid: int, db: Session = Depends(get_db), emp: Employee = Depends(admin_only)):
    from app.models import OrderItem, PurchaseOrderItem
    p = db.get(Product, pid)
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    used = db.scalar(select(func.count()).select_from(OrderItem).where(OrderItem.product_id == pid)) or \
        db.scalar(select(func.count()).select_from(PurchaseOrderItem).where(PurchaseOrderItem.product_id == pid))
    if used:
        raise HTTPException(409, "Товар є в замовленнях або закупівлях — деактивуйте його замість видалення")
    log_action(db, emp, "product_delete", f"Видалено товар {p.sku} «{p.name}»")
    db.delete(p)
    db.commit()
