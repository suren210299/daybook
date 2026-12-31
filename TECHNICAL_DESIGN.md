# Daybook Technical Design

## 1) Purpose

Daybook is a daily expense tracker where:

- users sign in with Supabase Auth,
- newly signed-up users start in `pending` state,
- approved users can manage only their own settings and expenses,
- admins manage account access (approve/block/promote) but **cannot** read other users’ expenses.

The design intentionally pushes privacy and authorization into the database (RLS + functions), with the FastAPI service acting as a thin, validated API layer.  

## 2) System architecture

### Components

1. **Frontend** (`frontend/`): React + Vite SPA.
2. **Backend** (`backend/`): FastAPI service exposing `/api/*`.
3. **Data/Auth** (`supabase/`): Supabase Postgres + Auth + RLS policies and SQL functions.

### Runtime flow

1. Browser loads SPA.
2. SPA calls `GET /api/config` to receive public Supabase URL/key.
3. SPA signs in/up directly with Supabase Auth.
4. SPA calls backend API with `Authorization: Bearer <supabase_access_token>`.
5. Backend forwards requests to Supabase REST as the signed-in user token.
6. Supabase validates token and enforces RLS.

## 3) Backend design (FastAPI)

File: `backend/app/main.py`

### API surface

- `GET /api/health`
- `GET /api/config`
- `GET /api/me`
- `PUT /api/settings`
- `GET /api/expenses?month=YYYY-MM`
- `GET /api/expenses.csv?month=YYYY-MM` (optional month)
- `POST /api/expenses`
- `PUT /api/expenses/{expense_id}`
- `DELETE /api/expenses/{expense_id}`
- `GET /api/admin/users`
- `PUT /api/admin/users/{user_id}`
- `GET /api/admin/history`

### Validation and typing

- Pydantic models enforce strict input (`extra="forbid"`).
- Money fields are decimal-constrained (`gt=0`, precision/scale checks).
- Month query is regex-validated (`YYYY-MM`).
- Categories are normalized/de-duplicated in settings input validator.

### Security-related behavior

- CSP, `X-Content-Type-Options`, and `Referrer-Policy` headers are set in middleware.
- `/api/*` responses include `Cache-Control: no-store`.
- OpenAPI/docs endpoints are disabled in production config.

### AuthZ model in backend

- `get_db()` extracts bearer token and creates a per-request `Database` client.
- Most data access relies on RLS.
- Admin routes additionally check role/status through `require_admin()` before calling admin APIs.

### Static serving

If `frontend/dist` exists, FastAPI serves the SPA at `/` using `StaticFiles`.

## 4) Database integration design

File: `backend/app/db.py`

### Key choices

- Backend uses Supabase **publishable key** only (no service role key).
- User access token is forwarded to Supabase REST in `Authorization`.
- Money values are parsed with `Decimal` to avoid floating-point drift.
- Supabase/network errors are translated into user-safe HTTP errors.

### Pagination strategy

- `all_rows()` performs offset/limit pagination (`PAGE=1000`) for complete result sets.

## 5) Reporting/export design

File: `backend/app/reports.py`

- `summarise()` computes:
  - total spend,
  - spend by day,
  - spend by category (sorted by total desc, then name),
  - budget and remaining amount.
- `to_csv()` outputs UTF-8 BOM CSV for spreadsheet compatibility.
- CSV injection prevention: category/note values beginning with formula-like prefixes are prefixed with `'`.

## 6) Frontend design (React SPA)

### Core modules

- `App.jsx`:
  - bootstrap (`connect()`),
  - auth state handling,
  - pending/blocked/approved UX,
  - role-based page navigation.
- `api.js`:
  - wraps backend API calls,
  - injects bearer token from Supabase session,
  - normalizes error handling and signs out on `401`.
- `Expenses.jsx`:
  - month/day expense workflows,
  - add/edit/delete,
  - monthly summaries and CSV download.
- `Settings.jsx`:
  - profile name, currency, optional budget, category management.
- `People.jsx` (admin only):
  - account approvals and role changes,
  - access change history view.
- `SignIn.jsx`:
  - sign in, sign up, password reset and recovery UX.

### Development integration

Vite dev server proxies `/api` to `http://127.0.0.1:8000` (`frontend/vite.config.js`).

## 7) Data model and authorization (Supabase)

Migrations:

- `supabase/migrations/0001_daybook.sql`
- `supabase/migrations/0002_access_history.sql`

### Tables

- `profiles`: identity + role/status lifecycle (`pending|approved|blocked`, `user|admin`).
- `user_settings`: per-user preferences (currency, optional monthly budget, categories).
- `expenses`: per-user expense rows.
- `access_changes`: immutable history of status/role changes.

### Initialization and triggers

- New auth users auto-create `profiles` + `user_settings`.
- Email changes in `auth.users` propagate to `profiles`.
- Access/role changes are logged into `access_changes`.

### RLS policy model

- `profiles`: self-read + admin-read, self-name update only.
- `user_settings`: own row only, only when approved.
- `expenses`: own rows only, only when approved.
- `access_changes`: readable by approved admins only.

### Privileged business function

- `public.admin_update_user(...)` (security definer):
  - only approved admins can change others,
  - prevents self-lockout (admin cannot change own access).

## 8) Deployment and packaging

### Local

- Frontend build is generated via Vite.
- FastAPI runs on port `8000`.
- Single `.env` file provides Supabase URL and publishable key.

### Container

`Dockerfile` performs:

1. Node build stage for SPA assets.
2. Python runtime stage for FastAPI.
3. Copies built frontend into backend runtime and serves via uvicorn (`0.0.0.0`, `PORT` env fallback `8000`).

## 9) Testing strategy

Current automated tests (`backend/tests/test_reports.py`) focus on pure reporting logic:

- Decimal precision correctness,
- category sorting,
- empty-budget behavior,
- CSV formula neutralization.

These are deterministic unit tests with no network dependency.

## 10) Design constraints and trade-offs

1. **Security first in DB layer**: Strong isolation comes from RLS and SQL functions, minimizing trust in API code.
2. **No backend master key**: Reduces blast radius of backend defects.
3. **Thin backend**: Easier to reason about and audit, but relies on Supabase availability.
4. **CSV compatibility and safety**: BOM + formula neutralization improve interoperability and safety.
5. **Admin separation**: Admins can govern access but not inspect private expenses.

## 11) Extension points

- Add additional reports (weekly trends, category budgets) in `reports.py` and new API routes.
- Add audit analytics over `access_changes` for governance dashboards.
- Add API/integration tests around auth + RLS contract.
- Introduce role variants (for example read-only admin) by extending SQL function and policy checks.
