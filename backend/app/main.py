import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analytics, auth, catalog, orders, people, purchasing, shop, staff
from app.db.base import Base
from app.db.session import engine
from app import models  # noqa: F401  (реєстрація моделей)
from app.api import finance

app = FastAPI(title="ArtStore API")
app.include_router(finance.router, prefix="/api")

origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])

for r in (auth.router, analytics.router, catalog.router, staff.router, people.router,
          orders.router, purchasing.router, shop.router):
    app.include_router(r, prefix="/api")


@app.on_event("startup")
def create_tables():
    # Для швидкого старту. Якщо використовуєте Alembic — міграції мають пріоритет.
    Base.metadata.create_all(bind=engine)


@app.get("/")
def read_root():
    return {"message": "Welcome to the ArtStore API!"}

