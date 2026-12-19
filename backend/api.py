from fastapi import FastAPI, Header, HTTPException, Depends
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import json
import os
import csv
import io
try:
    from . import db
    from .auth import AuthenticatedUser, get_current_user
    from .config import get_cors_origins
    from .postgres import financial
    from .schemas import BudgetCreate, BudgetUpdate, TransactionCreate, TransactionUpdate
    from .accounting.dates import DateContext, parse_context
except ImportError:
    import db
    from auth import AuthenticatedUser, get_current_user
    from config import get_cors_origins
    from postgres import financial
    from schemas import BudgetCreate, BudgetUpdate, TransactionCreate, TransactionUpdate
    from accounting.dates import DateContext, parse_context
from fastapi.responses import FileResponse
from datetime import date, datetime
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
    """Short commit id of the running deploy (Render sets RENDER_GIT_COMMIT)."""
    commit = str(environ.get("RENDER_GIT_COMMIT", "")).strip().lower()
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


@app.get("/healthz")
def healthz():
    revision = deployed_revision()
    # The revision lets deploy checks confirm which commit is live without the API docs.
    return {"status": "ok", "revision": revision} if revision else {"status": "ok"}

def get_config():
    """Loads your settings and API keys from config.json"""
    config_path = os.path.join(os.path.dirname(__file__), "config.json")
    with open(config_path, "r", encoding="utf-8") as f:
        return json.load(f)

def verify_pin(x_pin: str = Header(None)):
    """Rejects requests with an invalid PIN"""
    correct_pin = os.getenv("APP_PIN", "0000")

    if x_pin != correct_pin:
        raise HTTPException(
            status_code=401,
            detail="Unauthorized: Invalid PIN"
        )


def block_legacy_sqlite_financial_access():
    """Temporarily blocks shared SQLite financial routes until per-user storage is ready."""
    raise HTTPException(
        status_code=403,
        detail="Legacy SQLite financial access is disabled until user-isolated storage is available.",
    )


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


# --- 1. THE DASHBOARD DATA ROUTE ---
@app.get("/api/data", dependencies=[Depends(verify_pin), Depends(block_legacy_sqlite_financial_access)])
def get_dashboard_data(): # type: ignore
    db.init_db()
    transactions = db.all_rows()
    config_data = get_config()
    
    clean_config = {
        "currency": config_data.get("currency", "₹"),
        "monthlyBudget": config_data.get("monthlyBudget", 19800),
        "budgets": config_data.get("budgets", {})
    }
    
    return {
        "config": clean_config,
        "transactions": transactions
    } # type: ignore

# --- 2. THE DELETE TRANSACTION ROUTE ---
@app.delete("/api/transactions/{txn_id}", dependencies=[Depends(verify_pin), Depends(block_legacy_sqlite_financial_access)])
def delete_transaction(txn_id: int):
    db.delete_txn(txn_id)
    return {"status": "success"}


@app.post("/api/transactions", dependencies=[Depends(verify_pin), Depends(block_legacy_sqlite_financial_access)])
def create_transaction(transaction: TransactionCreate):
    config_data = get_config()
    allowed_categories = set(config_data.get("budgets", {}).keys()) | {"other"}

    if transaction.category not in allowed_categories:
        raise HTTPException(status_code=422, detail="Invalid transaction category")

    db.add(
        transaction.date.isoformat(),
        transaction.category,
        transaction.amount,
        transaction.note or transaction.category,
        transaction.type,
        transaction.chat_id,
    )
    return {"status": "success"}

# --- 3. THE EXPORT CSV ROUTE ---
@app.get("/api/export", dependencies=[Depends(verify_pin), Depends(block_legacy_sqlite_financial_access)])
def export_csv():
    transactions = db.all_rows()
    
    # Create a temporary spreadsheet in the server's memory
    output = io.StringIO()
    writer = csv.writer(output)
    
    # Write the column headers
    writer.writerow(["ID", "Date", "Category", "Amount", "Note", "Type"])
    
    # Write all the data rows
    for txn in transactions:
        writer.writerow([txn['id'], txn['date'], txn['category'], txn['amount'], txn['note'], txn['type']])
        
    output.seek(0)
    
    # Send it securely to the React frontend as a downloadable file
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=Personal Expense Tracer_export.csv"}
    ) # type: ignore
# --- 4. THE SQLITE SNAPSHOT ROUTE ---
@app.get("/api/backup", dependencies=[Depends(verify_pin), Depends(block_legacy_sqlite_financial_access)])
def create_snapshot():
    # Grabs the live expenses.db file and forces a download
    date_str = datetime.now().strftime("%Y_%m_%d")
    return FileResponse(
        db.DB_NAME, 
        media_type="application/octet-stream", 
        filename=f"backup_{date_str}.db"
    )
