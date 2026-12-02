import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer, OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.security import decode_token
from app.db.session import get_db
from app.models import Client, Employee, SystemLog

oauth2 = OAuth2PasswordBearer(tokenUrl="/api/auth/login")
_client_bearer = HTTPBearer(auto_error=False)


def current_client(
    creds: HTTPAuthorizationCredentials | None = Depends(_client_bearer),
    db: Session = Depends(get_db),
) -> Client:
    if not creds:
        raise HTTPException(401, "Потрібна авторизація клієнта")
    try:
        payload = decode_token(creds.credentials)
        if payload.get("role") != "client":
            raise HTTPException(401, "Недійсний токен клієнта")
        cid = int(payload["sub"])
    except Exception:
        raise HTTPException(401, "Сесія застаріла або токен невалідний")

    client = db.get(Client, cid)
    if not client:
        raise HTTPException(401, "Клієнта не знайдено")
    return client


def current_employee(token: str = Depends(oauth2), db: Session = Depends(get_db)) -> Employee:
    try:
        data = decode_token(token)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Недійсний або прострочений токен")
    emp = db.get(Employee, int(data["sub"]))
    if not emp or not emp.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Обліковий запис вимкнено")
    return emp


def any_staff(emp: Employee = Depends(current_employee)) -> Employee:
    if emp.role.name not in ("admin", "manager", "accountant"):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Недостатньо прав доступу")
    return emp


def require_roles(*allowed_roles: str):
    def checker(emp: Employee = Depends(any_staff)) -> Employee:
        if emp.role.name not in allowed_roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Недостатньо прав доступу")
        return emp
    return checker


admin_only = require_roles("admin")


def log_action(db: Session, emp: Employee, action: str, description: str) -> None:
    db.add(SystemLog(employee_id=emp.id, action=action, description=description))