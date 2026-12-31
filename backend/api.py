from fastapi import FastAPI, HTTPException, Depends
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import os
try:
    from .auth import AuthenticatedUser, get_current_user
    from .config import get_cors_origins
    from .postgres import categories, financial
    from .schemas import BudgetCreate, BudgetUpdate, CategoryCreate, CategoryUpdate, TransactionCreate, TransactionUpdate
    from .accounting.dates import DateContext, parse_context
except ImportError:
    from auth import AuthenticatedUser, get_current_user
    from config import get_cors_origins
    from postgres import categories, financial
    from schemas import BudgetCreate, BudgetUpdate, CategoryCreate, CategoryUpdate, TransactionCreate, TransactionUpdate
    from accounting.dates import DateContext, parse_context
from datetime import date
from uuid import UUID
from dotenv import load_dotenv

load_dotenv()


def api_docs_urls(environ=os.environ) -> dict:
    """Interactive docs and the OpenAPI schema are off unless explicitly enabled.

    They expose no data, but map every route for anyone (BUG-025). Set
    TRAKORIA_EXPOSE_API_DOCS=1 locally to use /docs.
    """
    enabled = str(environ.get("TRAKORIA_EXPOSE_API_DOCS", "")).strip().lower() in {"1", "true", "yes"}
    if enabled:
        return {"docs_url": "/docs", "redoc_url": "/redoc", "openapi_url": "/openapi.json"}
    return {"docs_url": None, "redoc_url": None, "openapi_url": None}


def deployed_revision(environ=os.environ) -> str | None:
    """Short commit id of the running deploy (set by Render or Vercel)."""
    commit = str(environ.get("RENDER_GIT_COMMIT") or environ.get("VERCEL_GIT_COMMIT_SHA") or "").strip().lower()
    if len(commit) >= 7 and len(commit) <= 40 and all(c in "0123456789abcdef" for c in commit):
        return commit[:7]
    return None


app = FastAPI(**api_docs_urls())

# --- SECURITY & MIDDLEWARE ---
# Allows your React app to talk to this Python server securely
app.add_middleware(
    CORSMiddleware,
    allow_origins=get_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def forbid_storing_responses(request, call_next):
    """Responses hold personal financial data: browsers and proxies must not keep copies."""
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


@app.get("/healthz")
def healthz():
    revision = deployed_revision()
    # The revision lets deploy checks confirm which commit is live without the API docs.
    return {"status": "ok", "revision": revision} if revision else {"status": "ok"}

def financial_context(month: str | None = None, today: str | None = None) -> DateContext:
    """Viewed month (YYYY-MM) and the user's local date (YYYY-MM-DD).

    Clients should send both. When both are omitted (older clients), the
    server's own date is used; this fallback is not timezone-aware.
    """
    if month is None and today is None:
        server_today = date.today()
        return DateContext(server_today.strftime("%Y-%m"), server_today)
    if month is None or today is None:
        raise HTTPException(status_code=422, detail="Provide both month (YYYY-MM) and today (YYYY-MM-DD).")
    try:
        return parse_context(month, today)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid month or today value.") from exc


@app.get("/api/auth/me")
def get_authenticated_user(current_user: AuthenticatedUser = Depends(get_current_user)):
    return {
        "user_id": current_user.user_id,
        "email": current_user.email,
    }


@app.get("/api/secure/data")
def get_secure_dashboard_data(
    current_user: AuthenticatedUser = Depends(get_current_user),
    context: DateContext = Depends(financial_context),
):
    return financial.dashboard_data(financial.get_financial_client(current_user), context)


@app.post("/api/secure/transactions")
def create_secure_transaction(
    transaction: TransactionCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return financial.create_transaction(financial.get_financial_client(current_user), transaction)


@app.patch("/api/secure/transactions/{txn_id}")
def update_secure_transaction(
    txn_id: str,
    transaction: TransactionUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return financial.update_transaction(financial.get_financial_client(current_user), txn_id, transaction)


@app.delete("/api/secure/transactions/{txn_id}")
def delete_secure_transaction(txn_id: str, current_user: AuthenticatedUser = Depends(get_current_user)):
    return financial.delete_transaction(financial.get_financial_client(current_user), txn_id)


@app.get("/api/secure/export")
def export_secure_csv(
    current_user: AuthenticatedUser = Depends(get_current_user),
    context: DateContext = Depends(financial_context),
):
    return StreamingResponse(
        iter([financial.export_csv(financial.get_financial_client(current_user), context)]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=Trakoria_export.csv"},
    )


@app.get("/api/secure/backup")
def create_secure_backup(
    current_user: AuthenticatedUser = Depends(get_current_user),
    context: DateContext = Depends(financial_context),
):
    return JSONResponse(
        financial.backup_json(financial.get_financial_client(current_user), context),
        headers={"Content-Disposition": "attachment; filename=trakoria_backup.json"},
    )


@app.get("/api/secure/budgets")
def list_secure_budgets(
    current_user: AuthenticatedUser = Depends(get_current_user),
    context: DateContext = Depends(financial_context),
):
    return financial.budget_payload(financial.get_financial_client(current_user), context)


@app.post("/api/secure/budgets")
def create_secure_budget(
    budget: BudgetCreate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return financial.create_budget(financial.get_financial_client(current_user), budget)


@app.patch("/api/secure/budgets/{budget_id}")
def update_secure_budget(
    budget_id: str,
    budget: BudgetUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return financial.update_budget(financial.get_financial_client(current_user), budget_id, budget)


@app.delete("/api/secure/budgets/{budget_id}")
def delete_secure_budget(budget_id: str, current_user: AuthenticatedUser = Depends(get_current_user)):
    return financial.delete_budget(financial.get_financial_client(current_user), budget_id)


@app.get("/api/secure/categories")
def list_secure_categories(current_user: AuthenticatedUser = Depends(get_current_user)):
    return categories.list_payload(financial.get_financial_client(current_user))


@app.post("/api/secure/categories")
def create_secure_category(category: CategoryCreate, current_user: AuthenticatedUser = Depends(get_current_user)):
    return categories.create(financial.get_financial_client(current_user), category)


@app.patch("/api/secure/categories/{category_id}")
def update_secure_category(
    category_id: UUID,
    category: CategoryUpdate,
    current_user: AuthenticatedUser = Depends(get_current_user),
):
    return categories.update(financial.get_financial_client(current_user), category_id, category)
