from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.deps import current_employee, log_action
from app.core.security import create_token, verify_password
from app.db.session import get_db
from app.models import Employee
from app.schemas import EmployeeOut, Token

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=Token)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    emp = db.scalar(select(Employee).where(Employee.email == form.username.strip().lower()))
    if not emp or not verify_password(form.password, emp.password_hash):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Невірний email або пароль")
    if not emp.is_active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Обліковий запис деактивовано")
    log_action(db, emp, "login", "Вхід до системи")
    db.commit()
    return Token(access_token=create_token(emp.id, emp.role.name))


@router.get("/me", response_model=EmployeeOut)
def me(emp: Employee = Depends(current_employee)):
    return EmployeeOut.from_emp(emp)
