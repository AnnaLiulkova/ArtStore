"""Наповнення БД тестовими даними.

Запуск (з папки backend):   python -m app.db.seed
Повне перестворення БД:     python -m app.db.seed --reset
"""
import random
import sys
from datetime import datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.security import hash_password
from app.db.base import Base
from app.db.session import SessionLocal, engine
from app.models import (
    Category, Client, ClientAddress, Employee, GiftCertificate, InventoryTransaction, Order, OrderItem,
    OrderStatus, Payment, PaymentMethod, Product, ProductCharacteristic, ProductImage, PurchaseOrder,
    PurchaseOrderItem, PurchaseOrderStatus, Review, Role, Supplier, SystemLog, TransactionType,
)

ADMIN_EMAIL, ADMIN_PASSWORD = "admin@artstore.ua", "Admin123!"
MANAGER_EMAIL, MANAGER_PASSWORD = "manager@artstore.ua", "Manager123!"

CATEGORIES = {
    "Фарби": ["Акрилові фарби", "Олійні фарби", "Акварель"],
    "Полотна та основи": ["Полотна на підрамнику", "Папір для малювання"],
    "Пензлі та інструменти": ["Пензлі", "Палітри та мастихіни"],
    "Графіка": ["Олівці", "Маркери та лайнери"],
}

# (категорія, sku, назва, ціна, знижка, залишок, характеристики)
PRODUCTS = [
    ("Акрилові фарби", "ACR-001", "Акрил Titanium White 250 мл", 185, None, 24, {"Об'єм": "250 мл", "Основа": "акрил"}),
    ("Акрилові фарби", "ACR-002", "Акрил Ultramarine 250 мл", 190, 165, 3, {"Об'єм": "250 мл", "Основа": "акрил"}),
    ("Акрилові фарби", "ACR-003", "Набір акрилу «Basic» 12 кольорів", 640, 560, 18, {"Кольорів": "12", "Об'єм": "22 мл"}),
    ("Олійні фарби", "OIL-001", "Олійна фарба Cadmium Red 40 мл", 320, None, 12, {"Об'єм": "40 мл"}),
    ("Олійні фарби", "OIL-002", "Набір олійних фарб «Studio» 24", 1850, 1590, 7, {"Кольорів": "24", "Об'єм": "12 мл"}),
    ("Акварель", "WAT-001", "Акварель «Академія» 24 кювети", 980, None, 15, {"Кювет": "24"}),
    ("Акварель", "WAT-002", "Акварель професійна 12 тюбиків", 1450, 1290, 0, {"Тюбиків": "12", "Об'єм": "10 мл"}),
    ("Полотна на підрамнику", "CAN-3040", "Полотно 30×40 см", 210, None, 40, {"Розмір": "30×40 см", "Матеріал": "бавовна"}),
    ("Полотна на підрамнику", "CAN-5070", "Полотно 50×70 см", 390, 340, 22, {"Розмір": "50×70 см", "Матеріал": "бавовна"}),
    ("Полотна на підрамнику", "CAN-8010", "Полотно 80×100 см", 780, None, 5, {"Розмір": "80×100 см", "Матеріал": "льон"}),
    ("Папір для малювання", "PAP-A3", "Альбом для акварелі A3, 20 арк.", 260, None, 30, {"Формат": "A3", "Щільність": "300 г/м²"}),
    ("Папір для малювання", "PAP-A4", "Скетчбук A4, 80 арк.", 195, 170, 45, {"Формат": "A4", "Щільність": "120 г/м²"}),
    ("Пензлі", "BRU-SET", "Набір синтетичних пензлів, 10 шт.", 340, None, 26, {"Кількість": "10 шт.", "Ворс": "синтетика"}),
    ("Пензлі", "BRU-SAB", "Пензель колонок №6", 420, 380, 9, {"Розмір": "№6", "Ворс": "колонок"}),
    ("Палітри та мастихіни", "PAL-001", "Набір мастихінів, 5 шт.", 295, None, 14, {"Кількість": "5 шт."}),
    ("Олівці", "PEN-24", "Кольорові олівці 24 кольори", 450, None, 32, {"Кольорів": "24"}),
    ("Олівці", "PEN-GR", "Набір графітних олівців 12 шт.", 220, 195, 2, {"Кількість": "12 шт."}),
    ("Маркери та лайнери", "MRK-36", "Маркери для скетчінгу 36 шт.", 1250, 1090, 11, {"Кількість": "36 шт."}),
]

SUPPLIERS = [("ArtSupply", "+380441234567"), ("ArtMarket", "+380442223344"), ("CanvasPro", "+380503334455")]

CLIENTS = [
    ("Анна", "Коваленко", "anna@example.com"), ("Олег", "Шевченко", "oleg@example.com"),
    ("Марія", "Бондар", "maria@example.com"), ("Ігор", "Мельник", "igor@example.com"),
    ("Софія", "Ткаченко", "sofia@example.com"), ("Дмитро", "Лисенко", "dmytro@example.com"),
]

REVIEWS = ["Чудова якість!", "Відмінний пігмент, рекомендую", "Дорого, але того варте", "Все як на фото", "Буду замовляти ще"]


def seed(reset: bool = False):
    if reset:
        Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if db.scalar(select(Employee).limit(1)):
            print("БД уже містить дані. Для повного перезапуску: python -m app.db.seed --reset")
            return
        random.seed(7)
        now = datetime.utcnow()

        # --- ролі та працівники ---
        admin_r, manager_r, accountant_r = Role(name="admin"), Role(name="manager"), Role(name="accountant")
        db.add_all([admin_r, manager_r, accountant_r])
        db.flush()
        admin = Employee(role_id=admin_r.id, first_name="Олена", last_name="Коваль", email=ADMIN_EMAIL,
                         phone="+380501112233", password_hash=hash_password(ADMIN_PASSWORD),
                         hired_at=now - timedelta(days=400))
        manager = Employee(role_id=manager_r.id, first_name="Іван", last_name="Петренко", email=MANAGER_EMAIL,
                           phone="+380677778899", password_hash=hash_password(MANAGER_PASSWORD),
                           hired_at=now - timedelta(days=200))
        accountant = Employee(
            role_id=accountant_r.id, first_name="Олена", last_name="Бухгалтер",
            email="accountant@artstore.ua", password_hash=hash_password("Accountant123!"),
            phone="+380670000099", is_active=True,
        )
        db.add_all([admin, manager, accountant])

        # --- категорії ---
        cat = {}
        for parent, kids in CATEGORIES.items():
            p = Category(name=parent)
            db.add(p)
            db.flush()
            cat[parent] = p
            for k in kids:
                c = Category(name=k, parent_id=p.id)
                db.add(c)
                db.flush()
                cat[k] = c

        # --- постачальники ---
        sups = [Supplier(name=n, phone=ph) for n, ph in SUPPLIERS]
        db.add_all(sups)

        # --- товари ---
        prods = []
        for cname, sku, name, price, disc, stock, chars in PRODUCTS:
            p = Product(category_id=cat[cname].id, sku=sku, name=name, base_price=Decimal(price),
                        discount_price=Decimal(disc) if disc else None, stock_quantity=0,
                        description=f"{name}. Підходить для студійної роботи та навчання.")
            p.images = [ProductImage(image_url=f"https://picsum.photos/seed/{sku}/400/400")]
            p.characteristics = [ProductCharacteristic(name=k, value=v) for k, v in chars.items()]
            db.add(p)
            prods.append((p, stock))
        db.flush()
        for p, stock in prods:  # початковий залишок — через транзакцію, щоб журнал складу був чесним
            p.stock_quantity = stock
            if stock:
                db.add(InventoryTransaction(product_id=p.id, employee_id=manager.id,
                                            transaction_type=TransactionType.purchase, quantity=stock,
                                            reason="Початковий залишок", created_at=now - timedelta(days=60)))
        P = [p for p, _ in prods]

        # --- клієнти ---
        clients = []
        for fn, ln, em in CLIENTS:
            c = Client(first_name=fn, last_name=ln, email=em, phone="+38099" + str(random.randint(1000000, 9999999)),
                       password_hash=hash_password("Client123!"), created_at=now - timedelta(days=random.randint(5, 120)))
            c.addresses = [ClientAddress(delivery_address=f"м. Київ, вул. Хрещатик, {random.randint(1, 99)}", is_default=True)]
            db.add(c)
            clients.append(c)
        db.flush()

        # --- замовлення (без списання залишку — він уже «після» цих продажів) ---
        statuses = [OrderStatus.completed] * 6 + [OrderStatus.shipped] * 2 + [OrderStatus.paid] * 2 + \
                   [OrderStatus.confirmed] * 2 + [OrderStatus.new] * 3 + [OrderStatus.cancelled]
        for i, st in enumerate(statuses):
            cl = random.choice(clients)
            order = Order(client_id=cl.id, shipping_address_id=cl.addresses[0].id, status=st,
                          created_at=now - timedelta(days=max(0, 28 - i * 2), hours=random.randint(0, 20)),
                          subtotal=0, total_amount=0, delivery_fee=Decimal(60))
            subtotal = Decimal(0)
            for p in random.sample(P, random.randint(1, 3)):
                qty = random.randint(1, 3)
                price = p.discount_price or p.base_price
                order.items.append(OrderItem(product_id=p.id, quantity=qty, price_at_purchase=price))
                subtotal += price * qty
            order.subtotal, order.total_amount = subtotal, subtotal + order.delivery_fee
            if st in (OrderStatus.paid, OrderStatus.shipped, OrderStatus.completed):
                order.payments.append(Payment(amount=order.total_amount, payment_method=PaymentMethod.card,
                                              transaction_date=order.created_at))
            db.add(order)

        # --- закупівлі: 2 отримані, 1 очікує (сценарій «20 замовлено → 18 прийшло») ---
        def purchase(sup, status, days_ago, lines):
            po = PurchaseOrder(supplier_id=sup.id, employee_id=manager.id, status=status,
                               order_date=now - timedelta(days=days_ago),
                               expected_delivery=(now + timedelta(days=5 - days_ago)).date())
            total = Decimal(0)
            for p, qty, cost in lines:
                po.items.append(PurchaseOrderItem(product_id=p.id, quantity=qty, purchase_price=Decimal(cost),
                                                  received_quantity=qty if status == PurchaseOrderStatus.received else 0))
                total += Decimal(cost) * qty
            po.total_cost = total
            db.add(po)

        by_sku = {p.sku: p for p in P}
        purchase(sups[0], PurchaseOrderStatus.received, 40, [(by_sku["ACR-001"], 30, 110), (by_sku["ACR-002"], 20, 115)])
        purchase(sups[2], PurchaseOrderStatus.received, 25, [(by_sku["CAN-3040"], 50, 120), (by_sku["CAN-5070"], 30, 230)])
        purchase(sups[0], PurchaseOrderStatus.pending, 2, [(by_sku["ACR-002"], 20, 115), (by_sku["PEN-GR"], 20, 120),
                                                           (by_sku["WAT-002"], 10, 900)])

        # --- відгуки ---
        for p in random.sample(P, 10):
            for cl in random.sample(clients, random.randint(1, 3)):
                db.add(Review(product_id=p.id, client_id=cl.id, rating=random.randint(4, 5), comment=random.choice(REVIEWS)))
        db.flush()
        for p in P:
            rs = [r.rating for r in p.reviews]
            p.reviews_count = len(rs)
            p.average_rating = Decimal(str(round(sum(rs) / len(rs), 2))) if rs else Decimal(0)

        db.add(GiftCertificate(code="GIFT-ART-0500", balance=Decimal(500), expires_at=now + timedelta(days=365)))
        db.add(SystemLog(employee_id=admin.id, action="seed", description="Початкове наповнення бази даних"))
        db.commit()
        print("Готово!\n"
              f"  Адмін:    {ADMIN_EMAIL} / {ADMIN_PASSWORD}\n"
              f"  Менеджер: {MANAGER_EMAIL} / {MANAGER_PASSWORD}")
    finally:
        db.close()


if __name__ == "__main__":
    seed(reset="--reset" in sys.argv)
