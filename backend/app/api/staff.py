from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import admin_only, log_action
from app.core.security import hash_password
from app.db.session import get_db
from app.models import Employee, Role, SystemLog
from app.schemas import EmployeeCreate, EmployeeOut, EmployeeUpdate
from app.core.deps import admin_only, log_action, require_roles

router = APIRouter(tags=["staff"])


def _role(db: Session, name: str) -> Role:
    r = db.scalar(select(Role).where(Role.name == name))
    if not r:
        raise HTTPException(400, "Невідома роль. Доступні: admin, manager")
    return r


@router.get("/roles")
def roles(db: Session = Depends(get_db), _: Employee = Depends(admin_only)):
    return [{"id": r.id, "name": r.name} for r in db.scalars(select(Role))]


@router.get("/employees", response_model=list[EmployeeOut])
def list_employees(db: Session = Depends(get_db), _: Employee = Depends(require_roles("admin", "accountant"))):
    return [EmployeeOut.from_emp(e) for e in db.scalars(select(Employee).order_by(Employee.id))]


@router.post("/employees", response_model=EmployeeOut, status_code=201)
def create_employee(body: EmployeeCreate, db: Session = Depends(get_db), me: Employee = Depends(admin_only)):
    email = body.email.lower()
    if db.scalar(select(Employee).where(Employee.email == email)):
        raise HTTPException(409, "Працівник з таким email вже існує")
    e = Employee(role_id=_role(db, body.role).id, first_name=body.first_name, last_name=body.last_name,
                 email=email, phone=body.phone, password_hash=hash_password(body.password))
    db.add(e)
    db.flush()
    log_action(db, me, "employee_create", f"Додано працівника {e.first_name} {e.last_name} ({body.role})")
    db.commit()
    return EmployeeOut.from_emp(e)


@router.put("/employees/{eid}", response_model=EmployeeOut)
def update_employee(eid: int, body: EmployeeUpdate, db: Session = Depends(get_db), me: Employee = Depends(admin_only)):
    e = db.get(Employee, eid)
    if not e:
        raise HTTPException(404, "Працівника не знайдено")
    data = body.model_dump(exclude_unset=True)
    if eid == me.id and (data.get("is_active") is False or (data.get("role") and data["role"] != "admin")):
        raise HTTPException(400, "Не можна позбавити прав або деактивувати власний обліковий запис")
    if "email" in data and data["email"]:
        data["email"] = data["email"].lower()
        dup = db.scalar(select(Employee).where(Employee.email == data["email"]))
        if dup and dup.id != eid:
            raise HTTPException(409, "Email уже зайнято")
    changes = []
    if "role" in data and data["role"]:
        e.role_id = _role(db, data.pop("role")).id
        changes.append("роль")
    if data.get("password"):
        e.password_hash = hash_password(data.pop("password"))
        changes.append("пароль")
    data.pop("password", None)
    if "is_active" in data and data["is_active"] is not None:
        changes.append("активовано" if data["is_active"] else "деактивовано")
    for k, v in data.items():
        if v is not None:
            setattr(e, k, v)
    log_action(db, me, "employee_update", f"Змінено працівника #{eid} {e.first_name} {e.last_name}"
               + (f" ({', '.join(changes)})" if changes else ""))
    db.commit()
    db.refresh(e)
    return EmployeeOut.from_emp(e)


@router.get("/logs")
def logs(limit: int = Query(100, le=500), action: str | None = None,
         db: Session = Depends(get_db), _: Employee = Depends(admin_only)):
    stmt = select(SystemLog).order_by(SystemLog.id.desc()).limit(limit)
    if action:
        stmt = stmt.where(SystemLog.action == action)
    return [{"id": l.id, "created_at": l.created_at, "action": l.action, "description": l.description,
             "employee": f"{l.employee.first_name} {l.employee.last_name}", "role": l.employee.role.name}
            for l in db.scalars(stmt)]
