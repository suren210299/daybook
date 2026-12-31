"""Talks to the Supabase database as the signed-in person.

Each request forwards that person's own access token, and the database checks the
token and applies its row level security rules. This service holds no secret key,
so a bug here cannot expose one person's expenses to another.
"""
import json
import os
from decimal import Decimal
from pathlib import Path

import httpx
from dotenv import load_dotenv
from fastapi import HTTPException, Request

load_dotenv(Path(__file__).resolve().parents[2] / ".env")

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_KEY = os.environ.get("SUPABASE_PUBLISHABLE_KEY", "")
if not SUPABASE_URL or not SUPABASE_KEY:
    raise RuntimeError(
        "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY. Copy .env.example to .env and fill it in."
    )

PAGE = 1000  # Supabase returns at most 1000 rows per request by default


class Database:
    def __init__(self, client: httpx.AsyncClient, token: str):
        self.client = client
        self.headers = {
            "apikey": SUPABASE_KEY,
            "Authorization": f"Bearer {token}",
            "Prefer": "return=representation",
        }

    async def request(self, method: str, path: str, params=None, body=None) -> list[dict]:
        try:
            res = await self.client.request(
                method, f"{SUPABASE_URL}/rest/v1/{path}",
                params=params, json=body, headers=self.headers,
            )
        except httpx.HTTPError:
            raise HTTPException(502, "Can't reach the database. Try again in a moment.")
        if res.is_success:
            # Decimal keeps money exact; floats would drift when added up.
            return json.loads(res.content, parse_float=Decimal) if res.content else []
        raise _translate(res)

    async def all_rows(self, path: str, params: dict) -> list[dict]:
        rows: list[dict] = []
        while True:
            page = await self.request(
                "GET", path, {**params, "limit": PAGE, "offset": len(rows)}
            )
            rows += page
            if len(page) < PAGE:
                return rows


def _translate(res: httpx.Response) -> HTTPException:
    try:
        error = res.json()
    except ValueError:
        error = {}
    code = error.get("code")
    if res.status_code == 401:
        return HTTPException(401, "Your session has ended. Sign in again.")
    if code == "42501":
        return HTTPException(403, "Your account doesn't have access to this.")
    if code == "P0001":
        return HTTPException(400, error.get("message", "That isn't allowed."))
    if code in ("23514", "22P02", "22003", "22001"):
        return HTTPException(422, "One of those values isn't valid.")
    print(f"Supabase error {res.status_code}: {res.text[:300]}", flush=True)
    return HTTPException(502, "The database returned an error. Try again in a moment.")


def get_db(request: Request) -> Database:
    scheme, _, token = request.headers.get("authorization", "").partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(401, "Sign in first.")
    return Database(request.app.state.http, token)
