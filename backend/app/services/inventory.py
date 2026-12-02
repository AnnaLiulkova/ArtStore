from app.models import Employee, InventoryTransaction, Product, TransactionType


class StockError(Exception):
    pass


def change_stock(db, product: Product, delta: int, ttype: TransactionType,
                 emp: Employee | None, reason: str) -> None:
    """Єдине місце, де змінюється залишок: оновлює stock_quantity і пише транзакцію."""
    if product.stock_quantity + delta < 0:
        raise StockError(f"Недостатньо товару «{product.name}» на складі "
                         f"(є {product.stock_quantity}, потрібно {-delta})")
    product.stock_quantity += delta
    db.add(InventoryTransaction(product_id=product.id, employee_id=emp.id if emp else None,
                                transaction_type=ttype, quantity=delta, reason=reason))
