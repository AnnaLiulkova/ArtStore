from datetime import date, datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.core.deps import any_staff, log_action
from app.db.session import get_db
from app.models import (
    Client, Employee, FinanceCategory, FinanceType, FinancialTransaction,
    Order, OrderStatus, Payment, Payroll, Product, PurchaseOrder,
    PurchaseOrderStatus, TransactionType, WorkSchedule,
)
from app.services.inventory import StockError, change_stock

router = APIRouter(prefix="/finance", tags=["finance"])


# ---------- Схеми ----------
class ExpenseIn(BaseModel):
    category: FinanceCategory
    amount: Decimal = Field(gt=0)
    payment_method: str = "iban"
    description: str


class ScheduleIn(BaseModel):
    employee_id: int
    work_date: date
    day_type: str = "work"  # "work" | "vacation" | "sick"
    hours_worked: Decimal = Field(ge=1, le=12)
    hourly_rate: Decimal = Field(ge=100, le=500)


class PayrollCalcIn(BaseModel):
    employee_id: int
    period_start: date
    period_end: date
    sales_percent: Decimal = Decimal("0.00")  # % від продажів (напр., 2% для менеджера)
    bonus: Decimal = Decimal("0.00")
    tax_rate: Decimal = Decimal("0.23")       # 18% ПДФО + 5% ВЗ


class SupplierPayIn(BaseModel):
    amount: Decimal = Field(gt=0)
    payment_method: str = "iban"


class SupplierReturnIn(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    action_type: str = "return"  # "return" | "exchange"
    reason: str = Field(min_length=2)
    refund_amount: Decimal = Decimal("0.00")


# ---------- Операційні витрати та рух коштів ----------
@router.post("/expenses", status_code=201)
def add_expense(body: ExpenseIn, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    if body.category == FinanceCategory.product_sale:
        raise HTTPException(400, "Для витрат оберіть категорію витрат (rent, utilities, marketing тощо)")
    tx = FinancialTransaction(
        finance_type=FinanceType.expense,
        category=body.category,
        amount=body.amount,
        payment_method=body.payment_method,
        description=body.description,
        employee_id=emp.id,
    )
    db.add(tx)
    log_action(db, emp, "finance_expense", f"Витрата {body.category.value}: {body.amount} грн ({body.description})")
    db.commit()
    return {"id": tx.id}


@router.get("/transactions")
def list_transactions(
    start_date: date | None = None,
    end_date: date | None = None,
    db: Session = Depends(get_db),
    _: Employee = Depends(any_staff),
):
    stmt = select(FinancialTransaction).order_by(FinancialTransaction.id.desc())
    if start_date:
        stmt = stmt.where(FinancialTransaction.created_at >= datetime.combine(start_date, datetime.min.time()))
    if end_date:
        stmt = stmt.where(FinancialTransaction.created_at <= datetime.combine(end_date, datetime.max.time()))
    return [
        {
            "id": t.id,
            "date": t.created_at,
            "type": t.finance_type.value,
            "category": t.category.value,
            "amount": float(t.amount),
            "payment_method": t.payment_method,
            "description": t.description,
        }
        for t in db.scalars(stmt)
    ]


# ---------- Табель та зарплата ----------
@router.get("/staff-summary")
def staff_hours_summary(
    start_date: date,
    end_date: date,
    db: Session = Depends(get_db),
    _: Employee = Depends(any_staff),
):
    emps = db.scalars(
        select(Employee)
        .options(selectinload(Employee.role))
        .where(Employee.is_active.is_(True))
        .order_by(Employee.id)
    ).all()
    schedules = db.scalars(
        select(WorkSchedule).where(WorkSchedule.work_date.between(start_date, end_date))
    ).all()

    by_emp: dict[int, dict] = {}
    for s in schedules:
        rec = by_emp.setdefault(s.employee_id, {"hours": Decimal("0"), "base": Decimal("0"), "shifts": 0})
        rec["hours"] += s.hours_worked
        rec["base"] += s.hours_worked * s.hourly_rate
        rec["shifts"] += 1

    return [
        {
            "id": e.id,
            "name": f"{e.first_name} {e.last_name}",
            "role": e.role.name,
            "shifts": by_emp.get(e.id, {}).get("shifts", 0),
            "hours": float(by_emp.get(e.id, {}).get("hours", 0)),
            "base_salary": float(by_emp.get(e.id, {}).get("base", 0)),
        }
        for e in emps
    ]


@router.post("/schedule", status_code=201)
def add_schedule(body: ScheduleIn, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    if not db.get(Employee, body.employee_id):
        raise HTTPException(404, "Працівника не знайдено")
    ws = WorkSchedule(**body.model_dump())
    db.add(ws)
    db.commit()
    return {"id": ws.id}


@router.post("/payroll/calculate", status_code=201)
def calculate_payroll(body: PayrollCalcIn, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    emp = db.get(Employee, body.employee_id)
    if not emp:
        raise HTTPException(404, "Працівника не знайдено")

    rows = db.scalars(
        select(WorkSchedule).where(
            WorkSchedule.employee_id == body.employee_id,
            WorkSchedule.work_date >= body.period_start,
            WorkSchedule.work_date <= body.period_end,
        )
    ).all()

    base = Decimal("0.00")
    for r in rows:
        coef = Decimal("0.7") if r.day_type == "sick" else Decimal("1.0")
        base += (r.hours_worked * r.hourly_rate * coef).quantize(Decimal("0.01"))

    # Комісія від продажів за період (якщо задано %)
    commission = Decimal("0.00")
    if body.sales_percent > 0:
        dt_from = datetime.combine(body.period_start, datetime.min.time())
        dt_to = datetime.combine(body.period_end, datetime.max.time())
        period_sales = db.scalar(
            select(func.coalesce(func.sum(Order.total_amount), 0))
            .where(Order.status.in_([OrderStatus.paid, OrderStatus.shipped, OrderStatus.completed]),
                   Order.created_at.between(dt_from, dt_to))
        ) or Decimal("0.00")
        commission = (period_sales * body.sales_percent / Decimal("100")).quantize(Decimal("0.01"))

    gross = base + commission + body.bonus
    tax = (gross * body.tax_rate).quantize(Decimal("0.01"))
    net = gross - tax

    pr = Payroll(
        employee_id=body.employee_id,
        period_start=body.period_start,
        period_end=body.period_end,
        base_salary=base + commission,
        bonus=body.bonus,
        tax_deduction=tax,
        net_salary=net,
        is_paid=False,
    )
    db.add(pr)
    db.commit()
    return {
        "id": pr.id,
        "base_salary": float(base),
        "commission": float(commission),
        "bonus": float(body.bonus),
        "tax": float(tax),
        "net_salary": float(net),
    }

@router.get("/payrolls")
def list_payrolls(
    start_date: date | None = None,
    end_date: date | None = None,
    db: Session = Depends(get_db),
    _: Employee = Depends(any_staff),
):
    """Відомість нарахування заробітної плати (таблиця по кожному працівнику)."""
    stmt = select(Payroll).options(selectinload(Payroll.employee).selectinload(Employee.role)).order_by(Payroll.id.desc())
    if start_date:
        stmt = stmt.where(Payroll.period_end >= start_date)
    if end_date:
        stmt = stmt.where(Payroll.period_start <= end_date)
    return [
        {
            "id": pr.id,
            "employee_id": pr.employee_id,
            "employee_name": f"{pr.employee.first_name} {pr.employee.last_name}",
            "role": pr.employee.role.name,
            "period_start": pr.period_start,
            "period_end": pr.period_end,
            "base_salary": float(pr.base_salary),
            "bonus": float(pr.bonus),
            "tax_deduction": float(pr.tax_deduction),
            "net_salary": float(pr.net_salary),
            "is_paid": pr.is_paid,
            "paid_at": pr.paid_at,
        }
        for pr in db.scalars(stmt)
    ]
    
@router.post("/payroll/{pid}/pay")
def pay_payroll(pid: int, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    pr = db.get(Payroll, pid)
    if not pr:
        raise HTTPException(404, "Відомість не знайдено")
    if pr.is_paid:
        raise HTTPException(409, "Зарплату за цією відомістю вже виплачено")

    pr.is_paid = True
    pr.paid_at = datetime.utcnow()

    db.add(FinancialTransaction(
        finance_type=FinanceType.expense,
        category=FinanceCategory.salary,
        amount=pr.net_salary,
        payment_method="iban",
        reference_id=pr.id,
        description=f"ЗП працівнику #{pr.employee_id} за {pr.period_start} — {pr.period_end}",
        employee_id=emp.id,
    ))
    if pr.tax_deduction > 0:
        db.add(FinancialTransaction(
            finance_type=FinanceType.expense,
            category=FinanceCategory.taxes,
            amount=pr.tax_deduction,
            payment_method="iban",
            reference_id=pr.id,
            description=f"Податки із ЗП працівника #{pr.employee_id}",
            employee_id=emp.id,
        ))
    log_action(db, emp, "payroll_pay", f"Виплачено ЗП №{pr.id}: {pr.net_salary} грн (податки {pr.tax_deduction} грн)")
    db.commit()
    return {"ok": True, "net_salary": float(pr.net_salary), "taxes": float(pr.tax_deduction)}


# ---------- Постачальники ----------
@router.post("/purchases/{pid}/pay")
def pay_supplier(pid: int, body: SupplierPayIn, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    po = db.get(PurchaseOrder, pid)
    if not po:
        raise HTTPException(404, "Закупівлю не знайдено")
    debt = po.total_cost - po.paid_amount
    if body.amount > debt:
        raise HTTPException(400, f"Сума перевищує залишок боргу ({debt} грн)")

    po.paid_amount += body.amount
    db.add(FinancialTransaction(
        finance_type=FinanceType.expense,
        category=FinanceCategory.procurement,
        amount=body.amount,
        payment_method=body.payment_method,
        reference_id=po.id,
        description=f"Оплата постачальнику «{po.supplier.name}» за закупівлею №{po.id}",
        employee_id=emp.id,
    ))
    log_action(db, emp, "supplier_pay", f"Сплачено {body.amount} грн за закупівлею №{po.id}")
    db.commit()
    return {"ok": True, "paid_amount": float(po.paid_amount), "remaining_debt": float(po.total_cost - po.paid_amount)}


@router.post("/supplier-returns", status_code=201)
def supplier_return_or_exchange(body: SupplierReturnIn, db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    p = db.get(Product, body.product_id)
    if not p:
        raise HTTPException(404, "Товар не знайдено")
    try:
        change_stock(
            db, p, -body.quantity, TransactionType.write_off, emp,
            f"{'Обмін' if body.action_type == 'exchange' else 'Повернення'} постачальнику: {body.reason}",
        )
    except StockError as e:
        raise HTTPException(409, str(e))

    if body.action_type == "return" and body.refund_amount > 0:
        db.add(FinancialTransaction(
            finance_type=FinanceType.income,
            category=FinanceCategory.other,
            amount=body.refund_amount,
            payment_method="iban",
            description=f"Повернення коштів від постачальника за {p.sku} ({body.reason})",
            employee_id=emp.id,
        ))

    log_action(db, emp, f"supplier_{body.action_type}", f"{p.sku} ({body.quantity} шт.): {body.reason}")
    db.commit()
    return {"ok": True, "stock_quantity": p.stock_quantity}


# ---------- Дашборд та звіти ----------
@router.get("/dashboard")
def finance_dashboard(start_date: date, end_date: date, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    dt_from = datetime.combine(start_date, datetime.min.time())
    dt_to = datetime.combine(end_date, datetime.max.time())

    all_in = db.scalar(select(func.coalesce(func.sum(FinancialTransaction.amount), 0))
                       .where(FinancialTransaction.finance_type == FinanceType.income)) or Decimal(0)
    all_out = db.scalar(select(func.coalesce(func.sum(FinancialTransaction.amount), 0))
                        .where(FinancialTransaction.finance_type == FinanceType.expense)) or Decimal(0)
    bank_balance = all_in - all_out

    period_in = db.scalar(select(func.coalesce(func.sum(FinancialTransaction.amount), 0))
                          .where(FinancialTransaction.finance_type == FinanceType.income,
                                 FinancialTransaction.created_at.between(dt_from, dt_to))) or Decimal(0)
    period_out = db.scalar(select(func.coalesce(func.sum(FinancialTransaction.amount), 0))
                           .where(FinancialTransaction.finance_type == FinanceType.expense,
                                  FinancialTransaction.created_at.between(dt_from, dt_to))) or Decimal(0)
    taxes_paid = db.scalar(select(func.coalesce(func.sum(FinancialTransaction.amount), 0))
                           .where(FinancialTransaction.category == FinanceCategory.taxes,
                                  FinancialTransaction.created_at.between(dt_from, dt_to))) or Decimal(0)

    payables = db.scalar(select(func.coalesce(func.sum(PurchaseOrder.total_cost - PurchaseOrder.paid_amount), 0))
                         .where(PurchaseOrder.status == PurchaseOrderStatus.received)) or Decimal(0)

    orders_total = db.scalar(select(func.coalesce(func.sum(Order.total_amount), 0))
                             .where(Order.status.notin_([OrderStatus.cancelled]))) or Decimal(0)
    payments_total = db.scalar(select(func.coalesce(func.sum(Payment.amount), 0))) or Decimal(0)
    receivables = max(Decimal(0), orders_total - payments_total)

    return {
        "bank_balance": float(bank_balance),
        "receivables": float(receivables),
        "revenue": float(period_in),
        "payables": float(payables),
        "expenses_paid": float(period_out),
        "taxes_paid": float(taxes_paid),
        "net_profit": float(period_in - period_out),
    }


@router.get("/management-report")
def management_report(start_date: date, end_date: date, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    dt_from = datetime.combine(start_date, datetime.min.time())
    dt_to = datetime.combine(end_date, datetime.max.time())

    sales_sum = db.scalar(select(func.coalesce(func.sum(Order.total_amount), 0))
                          .where(Order.status.notin_([OrderStatus.cancelled]),
                                 Order.created_at.between(dt_from, dt_to))) or Decimal(0)
    orders_count = db.scalar(select(func.count(Order.id))
                             .where(Order.created_at.between(dt_from, dt_to))) or 0
    new_clients = db.scalar(select(func.count(Client.id))
                            .where(Client.created_at.between(dt_from, dt_to))) or 0
    purchases_sum = db.scalar(select(func.coalesce(func.sum(PurchaseOrder.total_cost), 0))
                              .where(PurchaseOrder.status == PurchaseOrderStatus.received,
                                     PurchaseOrder.order_date.between(dt_from, dt_to))) or Decimal(0)
    deliveries_count = db.scalar(select(func.count(PurchaseOrder.id))
                                 .where(PurchaseOrder.status == PurchaseOrderStatus.received,
                                        PurchaseOrder.order_date.between(dt_from, dt_to))) or 0
    out_of_stock = db.scalar(select(func.count(Product.id)).where(Product.stock_quantity == 0)) or 0
    low_stock = db.scalar(select(func.count(Product.id))
                          .where(Product.stock_quantity > 0, Product.stock_quantity <= 5)) or 0

    return {
        "period": f"{start_date} — {end_date}",
        "sales_total": float(sales_sum),
        "orders_count": orders_count,
        "new_clients": new_clients,
        "purchases_total": float(purchases_sum),
        "deliveries_count": deliveries_count,
        "out_of_stock_products": out_of_stock,
        "low_stock_products": low_stock,
    }


@router.get("/shift-report")
def shift_report(report_type: str = "X", db: Session = Depends(get_db), emp: Employee = Depends(any_staff)):
    rtype = report_type.upper()
    if rtype not in ("X", "Z"):
        raise HTTPException(400, "Тип звіту має бути X або Z")

    today_start = datetime.combine(date.today(), datetime.min.time())
    orders_today = db.scalars(
        select(Order)
        .options(selectinload(Order.client))
        .where(Order.created_at >= today_start, Order.status != OrderStatus.cancelled)
        .order_by(Order.id.desc())
    ).all()
    gross_sales = sum((float(o.total_amount) for o in orders_today), 0.0)

    refunds_today = db.scalar(
        select(func.coalesce(func.sum(FinancialTransaction.amount), 0))
        .where(FinancialTransaction.category == FinanceCategory.refund, FinancialTransaction.created_at >= today_start)
    ) or Decimal(0)

    if rtype == "Z":
        log_action(db, emp, "shift_z_report", f"Закрито зміну (Z-звіт): чеків {len(orders_today)}, виручка {gross_sales:.2f} грн")
        db.commit()

    return {
        "report_type": rtype,
        "generated_at": datetime.utcnow(),
        "employee": f"{emp.first_name} {emp.last_name}",
        "checks_count": len(orders_today),
        "gross_sales": round(gross_sales, 2),
        "refunds": float(refunds_today),
        "net_shift_total": round(gross_sales - float(refunds_today), 2),
        "checks": [
            {
                "order_id": o.id,
                "receipt_number": f"CHK-{o.id:06d}",
                "time": o.created_at,
                "client": f"{o.client.first_name} {o.client.last_name}" if o.client else "—",
                "total": float(o.total_amount),
            }
            for o in orders_today
        ],
    }


@router.get("/reports/pnl")
def pnl_report(start_date: date, end_date: date, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    rows = db.execute(
        select(
            FinancialTransaction.finance_type,
            FinancialTransaction.category,
            func.sum(FinancialTransaction.amount),
        )
        .where(
            FinancialTransaction.created_at >= datetime.combine(start_date, datetime.min.time()),
            FinancialTransaction.created_at <= datetime.combine(end_date, datetime.max.time()),
        )
        .group_by(FinancialTransaction.finance_type, FinancialTransaction.category)
    ).all()

    income, expense = {}, {}
    total_in, total_out = Decimal(0), Decimal(0)
    for ftype, cat, total in rows:
        if ftype == FinanceType.income:
            income[cat.value] = float(total)
            total_in += total
        else:
            expense[cat.value] = float(total)
            total_out += total

    return {
        "period": f"{start_date} — {end_date}",
        "total_income": float(total_in),
        "total_expense": float(total_out),
        "net_profit": float(total_in - total_out),
        "income_by_category": income,
        "expense_by_category": expense,
    }


@router.get("/reports/full")
def full_accounting_report(start_date: date, end_date: date, db: Session = Depends(get_db), _: Employee = Depends(any_staff)):
    dt_from = datetime.combine(start_date, datetime.min.time())
    dt_to = datetime.combine(end_date, datetime.max.time())

    sales_sum = db.scalar(
        select(func.coalesce(func.sum(Order.total_amount), 0))
        .where(Order.status.notin_([OrderStatus.cancelled]), Order.created_at.between(dt_from, dt_to))
    ) or Decimal(0)

    stock_items = db.scalars(select(Product).order_by(Product.stock_quantity.asc())).all()
    stock_summary = [
        {"id": p.id, "sku": p.sku, "name": p.name, "stock": p.stock_quantity, "unit_price": float(p.base_price)}
        for p in stock_items
    ]

    supplier_debts = db.scalars(
        select(PurchaseOrder).options(selectinload(PurchaseOrder.supplier)).where(PurchaseOrder.status == PurchaseOrderStatus.received)
    ).all()
    debts_list = [
        {
            "id": po.id,
            "supplier": po.supplier.name,
            "total_cost": float(po.total_cost),
            "paid_amount": float(po.paid_amount),
            "debt": float(max(Decimal(0), po.total_cost - po.paid_amount)),
        }
        for po in supplier_debts
    ]

    payrolls = db.scalars(
        select(Payroll).options(selectinload(Payroll.employee)).where(Payroll.period_start >= start_date, Payroll.period_end <= end_date)
    ).all()
    payroll_list = [
        {
            "id": pr.id,
            "employee": f"{pr.employee.first_name} {pr.employee.last_name}",
            "base_salary": float(pr.base_salary),
            "bonus": float(pr.bonus),
            "tax_deduction": float(pr.tax_deduction),
            "net_salary": float(pr.net_salary),
            "is_paid": pr.is_paid,
        }
        for pr in payrolls
    ]

    return {
        "period": f"{start_date} — {end_date}",
        "sales_and_revenue": float(sales_sum),
        "stock_balances": stock_summary,
        "supplier_settlements": debts_list,
        "payroll_sheet": payroll_list,
    }