from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from .db import SUPABASE_KEY, SUPABASE_URL, Database, get_db
from .reports import summarise, to_csv


@asynccontextmanager
async def lifespan(app: FastAPI):
    async with httpx.AsyncClient(timeout=15) as client:
        app.state.http = client
        yield


app = FastAPI(title="Daybook", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)

DB = Annotated[Database, Depends(get_db)]
Month = Annotated[str, Query(pattern=r"^20\d\d-(0[1-9]|1[0-2])$")]
Money = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]
Label = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ExpenseIn(Strict):
    spent_on: date = Field(ge=date(2000, 1, 1), lt=date(2100, 1, 1))
    amount: Money
    category: Label
    note: Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)] = ""


class SettingsIn(Strict):
    full_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=80)]
    currency: Annotated[str, StringConstraints(pattern=r"^[A-Z]{3}$")]
    monthly_budget: Money | None
    categories: Annotated[list[Label], Field(min_length=1, max_length=30)]

    @field_validator("categories")
    @classmethod
    def no_repeats(cls, names):
        return list({n.casefold(): n for n in reversed(names)}.values())[::-1]


class AccessIn(Strict):
    status: Literal["pending", "approved", "blocked"]
    role: Literal["user", "admin"]


@app.middleware("http")
async def headers(request: Request, call_next):
    res = await call_next(request)
    res.headers["Content-Security-Policy"] = (
        f"default-src 'self'; connect-src 'self' {SUPABASE_URL}; "
        "style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; "
        "frame-ancestors 'none'; base-uri 'none'"
    )
    res.headers["X-Content-Type-Options"] = "nosniff"
    res.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        res.headers["Cache-Control"] = "no-store"
    return res


async def my_settings(db: Database) -> dict:
    # The database returns settings only for approved accounts.
    rows = await db.request("GET", "user_settings", {"select": "currency,monthly_budget,categories"})
    if not rows:
        raise HTTPException(403, "Your account is waiting for an admin to approve it.")
    return rows[0]


def in_month(month: str) -> dict:
    year, number = map(int, month.split("-"))
    after = date(year + number // 12, number % 12 + 1, 1)
    return {"and": f"(spent_on.gte.{month}-01,spent_on.lt.{after})"}


@app.get("/api/health")
async def health():
    return {"ok": True}


@app.get("/api/config")
async def config():
    """Public values the browser needs in order to sign in."""
    return {"url": SUPABASE_URL, "key": SUPABASE_KEY}


@app.get("/api/me")
async def me(db: DB):
    rows = await db.request("GET", "rpc/my_profile")
    if not rows:
        raise HTTPException(401, "This account no longer exists.")
    profile = {k: rows[0][k] for k in ("id", "email", "full_name", "role", "status")}
    approved = profile["status"] == "approved"
    return {**profile, "settings": await my_settings(db) if approved else None}


@app.put("/api/settings")
async def save_settings(data: SettingsIn, db: DB):
    values = data.model_dump(mode="json")
    name = values.pop("full_name")
    # Policies limit both updates to the caller's own row.
    if not await db.request("PATCH", "user_settings", {"user_id": "not.is.null"}, values):
        raise HTTPException(403, "Your account is waiting for an admin to approve it.")
    await db.request("PATCH", "profiles", {"id": "not.is.null"}, {"full_name": name})
    return await me(db)


COLUMNS = "id,spent_on,amount,category,note"


@app.get("/api/expenses")
async def month_view(month: Month, db: DB):
    settings = await my_settings(db)
    rows = await db.all_rows(
        "expenses", {"select": COLUMNS, "order": "spent_on.desc,created_at.desc,id", **in_month(month)}
    )
    return {"expenses": rows, "summary": summarise(rows, settings["monthly_budget"])}


@app.get("/api/expenses.csv")
async def export(db: DB, month: Month | None = None):
    settings = await my_settings(db)
    rows = await db.all_rows(
        "expenses",
        {"select": COLUMNS, "order": "spent_on,created_at,id", **(in_month(month) if month else {})},
    )
    return Response(to_csv(rows, settings["currency"]), media_type="text/csv; charset=utf-8")


@app.post("/api/expenses", status_code=201)
async def add_expense(data: ExpenseIn, db: DB):
    rows = await db.request("POST", "expenses", {"select": COLUMNS}, data.model_dump(mode="json"))
    return rows[0]


@app.put("/api/expenses/{expense_id}")
async def edit_expense(expense_id: UUID, data: ExpenseIn, db: DB):
    rows = await db.request(
        "PATCH", "expenses", {"id": f"eq.{expense_id}", "select": COLUMNS}, data.model_dump(mode="json")
    )
    if not rows:
        raise HTTPException(404, "That expense no longer exists.")
    return rows[0]


@app.delete("/api/expenses/{expense_id}", status_code=204)
async def delete_expense(expense_id: UUID, db: DB):
    if not await db.request("DELETE", "expenses", {"id": f"eq.{expense_id}", "select": "id"}):
        raise HTTPException(404, "That expense no longer exists.")


async def require_admin(db: DB) -> Database:
    rows = await db.request("GET", "rpc/my_profile")
    if not rows or rows[0]["role"] != "admin" or rows[0]["status"] != "approved":
        raise HTTPException(403, "Only an admin can do this.")
    return db


Admin = Annotated[Database, Depends(require_admin)]


@app.get("/api/admin/users")
async def list_users(db: Admin):
    return await db.all_rows(
        "profiles", {"select": "id,email,full_name,role,status,created_at", "order": "created_at.desc,id"}
    )


@app.put("/api/admin/users/{user_id}")
async def set_access(user_id: UUID, data: AccessIn, db: Admin):
    # The database checks again that the caller is an admin.
    rows = await db.request(
        "POST", "rpc/admin_update_user", None,
        {"target": str(user_id), "new_status": data.status, "new_role": data.role},
    )
    if not rows:
        raise HTTPException(404, "That person no longer has an account.")
    return {k: rows[0][k] for k in ("id", "email", "full_name", "role", "status", "created_at")}


@app.get("/api/admin/history")
async def access_history(db: Admin):
    return await db.all_rows(
        "access_changes",
        {"select": "id,changed_at,user_email,changed_by_email,old_status,new_status,old_role,new_role",
         "order": "id.desc"},
    )


# In production this service also serves the built React app.
dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="app")
