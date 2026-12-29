from __future__ import annotations

import contextvars
import csv
import io
import logging
import re
from concurrent.futures import ThreadPoolExecutor
from http.cookiejar import DefaultCookiePolicy
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from urllib.parse import quote

import requests
from fastapi import HTTPException

try:
    from ..auth import AuthenticatedUser
    from ..config import SupabaseSettings, get_supabase_settings
    from ..schemas import BudgetCreate, BudgetUpdate, TransactionCreate, TransactionUpdate
    from ..accounting.budget_periods import BudgetRule, Entry, budget_window, evaluate
    from ..accounting.dates import DateContext, month_window
    from ..accounting.money import format_canonical
except ImportError:
    from auth import AuthenticatedUser
    from config import SupabaseSettings, get_supabase_settings
    from schemas import BudgetCreate, BudgetUpdate, TransactionCreate, TransactionUpdate
    from accounting.budget_periods import BudgetRule, Entry, budget_window, evaluate
    from accounting.dates import DateContext, month_window
    from accounting.money import format_canonical


logger = logging.getLogger(__name__)
STORAGE_ERROR_DETAIL = "Supabase financial storage request failed."
DUPLICATE_DETAIL = "This record already exists."
TRANSACTION_ID_CONFLICT_DETAIL = "This entry was already saved with different details."
_UNIQUE_VIOLATION = "23505"
_EMAIL_PATTERN = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_BEARER_PATTERN = re.compile(r"Bearer\s+[A-Za-z0-9._~+/=-]+", re.IGNORECASE)
_JWT_PATTERN = re.compile(r"\beyJ[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+){1,2}\b")
_FILTER_PATTERN = re.compile(r"((?:^|[?&])[\w.]+=(?:eq|neq|gt|gte|lt|lte|like|ilike|in)\.)[^&]+")
# PostgREST caps every response (max_rows, 1000 by default) without an error,
# so list reads are paged. PAGE_SIZE must not exceed the server's max_rows for
# the single-request fast path; correctness does not depend on it.
PAGE_SIZE = 1000
MAX_LIST_ROWS = 1_000_000
_CONTENT_RANGE_TOTAL = re.compile(r"^(?:\d+-\d+|\*)/(\d+)$")
POOL_SIZE = 32
MAX_PARALLEL_MONTHS = 60


def _new_session() -> requests.Session:
    """One keep-alive connection pool for all Supabase REST calls.

    Reusing connections avoids a new TCP and TLS handshake per call, which is
    paid on every hop between the API host and Supabase. The session holds no
    per-user state: credentials are passed on each request, cookies are
    refused (so nothing set by Supabase or its CDN is ever shared between
    users), and redirects are not followed.
    """
    session = requests.Session()
    session.cookies.set_policy(DefaultCookiePolicy(allowed_domains=[]))
    adapter = requests.adapters.HTTPAdapter(pool_connections=4, pool_maxsize=POOL_SIZE, max_retries=0)
    session.mount("https://", adapter)
    session.mount("http://", adapter)
    return session


_SESSION = _new_session()
# Independent reads of one request run side by side; small, process-wide pool.
_READS = ThreadPoolExecutor(max_workers=12, thread_name_prefix="supabase-read")


def _send(method: str, url: str, **kwargs):
    return _SESSION.request(method, url, allow_redirects=False, **kwargs)


def _in_parallel(*calls):
    """Run zero-argument callables concurrently; return results in order.

    Each runs in a copy of the caller's context (request-scoped context
    variables stay visible). All calls finish before returning; the first
    failure, in argument order, is re-raised.
    """
    futures = [_READS.submit(contextvars.copy_context().run, call) for call in calls]
    outcomes = []
    for future in futures:
        try:
            outcomes.append((True, future.result()))
        except BaseException as exc:  # collected so every call completes first
            outcomes.append((False, exc))
    for ok, value in outcomes:
        if not ok:
            raise value
    return [value for _, value in outcomes]


@dataclass(frozen=True)
class SupabaseRestClient:
    settings: SupabaseSettings
    user: AuthenticatedUser

    def __post_init__(self):
        if not self.settings.normalized_url or not self.settings.anon_key:
            raise HTTPException(status_code=503, detail="Supabase financial storage is not configured.")

    @property
    def rest_url(self) -> str:
        return f"{self.settings.normalized_url}/rest/v1"

    @property
    def headers(self) -> dict[str, str]:
        return {
            "apikey": self.settings.anon_key or "",
            "Authorization": f"Bearer {self.user.access_token}",
        }

    def request(self, method: str, path: str, **kwargs):
        upstream_path = path.lstrip("/")
        headers = {
            **self.headers,
            **kwargs.pop("headers", {}),
        }
        try:
            response = _send(
                method,
                f"{self.rest_url}/{upstream_path}",
                headers=headers,
                timeout=10,
                **kwargs,
            )
            response.request_method = method.upper()
            response.request_path = upstream_path
        except requests.Timeout as exc:
            _log_storage_failure(method, upstream_path, reason="timeout", exc=exc)
            raise _storage_error() from exc
        except requests.RequestException as exc:
            _log_storage_failure(method, upstream_path, reason="request_exception", exc=exc)
            raise _storage_error() from exc

        # A unique constraint refused the write: a definite answer, not an outage.
        if response.status_code == 409 and _upstream_code(response) == _UNIQUE_VIOLATION:
            raise DuplicateRecord()

        # Redirects are never followed (see _send); treat them as failures too.
        if response.status_code >= 300:
            _log_storage_failure(
                method,
                upstream_path,
                status_code=response.status_code,
                reason="http_error",
                response=response,
            )
            raise StorageRejected(_upstream_code(response))

        return response


class DuplicateRecord(HTTPException):
    """The database already holds a record with these unique values."""

    def __init__(self, detail: str = DUPLICATE_DETAIL):
        super().__init__(status_code=409, detail=detail)


def _upstream_code(response) -> str | None:
    try:
        payload = response.json()
    except ValueError:
        return None
    code = payload.get("code") if isinstance(payload, dict) else None
    return code if isinstance(code, str) else None


class StorageRejected(HTTPException):
    """Storage answered with an error. The code is for callers here, never for clients."""

    def __init__(self, upstream_code: str | None):
        super().__init__(status_code=502, detail=STORAGE_ERROR_DETAIL)
        self.upstream_code = upstream_code


def _storage_error() -> HTTPException:
    return HTTPException(status_code=502, detail=STORAGE_ERROR_DETAIL)


def _redact(value: Any) -> str:
    text = str(value or "")
    text = _BEARER_PATTERN.sub("Bearer [REDACTED]", text)
    text = _JWT_PATTERN.sub("[REDACTED_JWT]", text)
    text = _EMAIL_PATTERN.sub("[REDACTED_EMAIL]", text)
    text = _FILTER_PATTERN.sub(r"\1[REDACTED]", text)
    return text[:300]


def _safe_upstream_error(response) -> dict[str, str | None]:
    try:
        payload = response.json()
    except ValueError:
        return {"code": None, "message": "non_json_error_response"}

    if not isinstance(payload, dict):
        return {"code": None, "message": "unexpected_error_shape"}

    code = payload.get("code") or payload.get("error_code") or payload.get("error")
    message = payload.get("message") or payload.get("msg") or payload.get("error_description")
    return {
        "code": _redact(code) if code else None,
        "message": _redact(message) if message else None,
    }


def _log_storage_failure(
    method: str,
    path: str,
    *,
    reason: str,
    status_code: int | None = None,
    response=None,
    exc: BaseException | None = None,
) -> None:
    import json

    safe_method = method.upper() if type(method) is str else "unknown"
    if safe_method not in {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}:
        safe_method = "unknown"
    safe_path = path.split("?", 1)[0].split("#", 1)[0].strip("/").split("/", 1)[0] if type(path) is str else "unknown"
    if safe_path not in {"transactions", "budgets", "categories"}:
        safe_path = "unknown"
    safe_status = status_code if type(status_code) is int and 100 <= status_code <= 599 else None
    safe_reason = reason if type(reason) is str and reason in {
        "http_error", "timeout", "request_exception", "malformed_json", "unexpected_json_shape",
        "pagination_error",
    } else "unknown"
    exception_types = {
        requests.RequestException, requests.Timeout, requests.ConnectTimeout, requests.ReadTimeout,
        requests.ConnectionError, requests.HTTPError, requests.TooManyRedirects,
        requests.exceptions.SSLError, requests.exceptions.ProxyError,
        requests.exceptions.InvalidURL, requests.exceptions.InvalidSchema,
        requests.exceptions.MissingSchema, requests.exceptions.InvalidHeader,
        requests.exceptions.JSONDecodeError, json.JSONDecodeError, ValueError,
    }
    safe_exception = type(exc).__name__ if type(exc) in exception_types else None
    # Accept known diagnostic codes only; never render arbitrary upstream strings.
    allowed_codes = {
        "PGRST000", "PGRST001", "PGRST002", "PGRST003", "PGRST100", "PGRST102",
        "PGRST103", "PGRST105", "PGRST106", "PGRST107", "PGRST108", "PGRST116",
        "PGRST200", "PGRST201", "PGRST202", "PGRST203", "PGRST204", "PGRST205",
        "PGRST300", "PGRST301", "PGRST302", "PGRST303",
        "42501", "42703", "42P01", "23502", "23503", "23505", "23514",
        "22P02", "22003", "57014", "53300",
    }
    safe_code = None
    if response is not None:
        try:
            payload = response.json()
            if type(payload) is dict:
                for field in ("code", "error_code", "error"):
                    candidate = payload.get(field)
                    if type(candidate) is str and candidate in allowed_codes:
                        safe_code = candidate
                        break
        except Exception:
            # Diagnostic parsing must not replace the original storage failure.
            pass
    logger.warning(
        "Supabase financial storage request failed method=%s table=%s status=%s code=%s reason=%s exception=%s",
        safe_method, safe_path, safe_status if safe_status is not None else "none",
        safe_code or "none", safe_reason, safe_exception or "none",
        extra={
            "upstream_method": safe_method,
            "upstream_path": safe_path,
            "upstream_status_code": safe_status,
            "upstream_error_code": safe_code,
            "upstream_failure_reason": safe_reason,
            "upstream_exception_type": safe_exception,
        },
    )


def get_financial_client(user: AuthenticatedUser) -> SupabaseRestClient:
    return SupabaseRestClient(get_supabase_settings(), user)


def _json(response) -> list[dict[str, Any]]:
    try:
        data = response.json()
    except ValueError as exc:
        _log_storage_failure(
            getattr(response, "request_method", "GET"),
            getattr(response, "request_path", getattr(response, "url", "unknown")),
            status_code=getattr(response, "status_code", None),
            reason="malformed_json",
            exc=exc,
        )
        raise _storage_error() from exc

    if not isinstance(data, list):
        _log_storage_failure(
            getattr(response, "request_method", "GET"),
            getattr(response, "request_path", getattr(response, "url", "unknown")),
            status_code=getattr(response, "status_code", None),
            reason="unexpected_json_shape",
        )
        raise _storage_error()

    return data


def _affected_rows(response, detail: str = "Transaction not found") -> list[dict[str, Any]]:
    rows = _json(response)
    if not rows:
        raise HTTPException(status_code=404, detail=detail)

    return rows


def _require_rows(rows: list[dict[str, Any]], detail: str = "Record not found") -> list[dict[str, Any]]:
    if not rows:
        raise HTTPException(status_code=404, detail=detail)

    return rows


def _decimal(value: Any) -> Decimal:
    """Exact Decimal from a PostgREST numeric (JSON number or string)."""
    return Decimal(str(value if value is not None else "0"))


def _money(value: Any) -> str:
    """Canonical exact money text, e.g. "1300.50"; never a binary float."""
    return format_canonical(_decimal(value))


def _category_id(row: dict[str, Any]) -> str:
    # Full rows embed the category; lean evaluation rows carry only category_id.
    return str((row.get("categories") or {}).get("id") or row.get("category_id") or "uncategorized")


def _category_name(category: dict[str, Any] | None) -> str:
    if not category:
        return "other"
    return str(category.get("name") or "other").lower()


def _range_total(response) -> int | None:
    match = _CONTENT_RANGE_TOTAL.match(str(getattr(response, "headers", {}).get("Content-Range", "")).strip())
    return int(match.group(1)) if match else None


def _pagination_failure(table: str) -> HTTPException:
    _log_storage_failure("GET", table, reason="pagination_error")
    return _storage_error()


def _read_all(
    client: SupabaseRestClient, table: str, select: str, sort_column: str, filters: str = "",
) -> list[dict[str, Any]]:
    """Every row visible to the user, newest first, across PostgREST pages.

    Keyset pagination on (sort_column desc, id desc): each page continues
    strictly after the last row seen, so the cursor always advances and rows
    are neither repeated nor skipped by offset drift. The first page asks for
    an exact count, so a server row cap smaller than PAGE_SIZE still yields
    every row; reading stops at the count or at an empty page.
    """
    base = f"{table}?select={select}{filters}&order={sort_column}.desc,id.desc&limit={PAGE_SIZE}"
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    total: int | None = None
    cursor: tuple[str, str] | None = None
    while True:
        path = base
        headers = {}
        if cursor is None:
            headers["Prefer"] = "count=exact"
        else:
            value, row_id = (quote(part, safe="-:") for part in cursor)
            path += f"&or=({sort_column}.lt.{value},and({sort_column}.eq.{value},id.lt.{row_id}))"
        response = client.request("GET", path, headers=headers)
        page = _json(response)
        if cursor is None:
            total = _range_total(response)
        if not page:
            break
        for row in page:
            row_id, value = row.get("id"), row.get(sort_column)
            if not isinstance(row_id, str) or not isinstance(value, str) or row_id in seen:
                raise _pagination_failure(table)
            seen.add(row_id)
            rows.append(row)
        if len(rows) > MAX_LIST_ROWS:
            raise _pagination_failure(table)
        if total is not None and len(rows) >= total:
            break
        last = page[-1]
        cursor = (last[sort_column], last["id"])
    return rows


def list_categories(client: SupabaseRestClient) -> list[dict[str, Any]]:
    return _json(client.request(
        "GET",
        "categories?select=id,name,type&order=name.asc",
    ))


def list_budgets(client: SupabaseRestClient) -> list[dict[str, Any]]:
    return _read_all(client, "budgets", "id,amount,period,start_date,end_date,categories(id,name,type)", "start_date")


def list_transactions(
    client: SupabaseRestClient, start: date | None = None, end_exclusive: date | None = None,
) -> list[dict[str, Any]]:
    """Transactions, optionally limited to start <= transaction_date < end_exclusive."""
    filters = ""
    if start is not None:
        filters += f"&transaction_date=gte.{start.isoformat()}"
    if end_exclusive is not None:
        filters += f"&transaction_date=lt.{end_exclusive.isoformat()}"
    return _read_all(
        client, "transactions", "id,transaction_date,amount,note,type,categories(id,name,type)", "transaction_date", filters,
    )


def _evaluation_rows(client: SupabaseRestClient, start: date, end_exclusive: date) -> list[dict[str, Any]]:
    """Only what budget evaluation needs, for start <= date < end_exclusive.

    No note and no category join, and one parallel request per calendar month
    instead of one long sequential page walk (BUG-009 follow-up).
    """
    chunks: list[tuple[date, date]] = []
    cursor = start
    while cursor < end_exclusive:
        if len(chunks) == MAX_PARALLEL_MONTHS:
            # A long or open-ended budget (BUG-041): one paged read instead.
            chunks = [(start, end_exclusive)]
            break
        next_month = date(cursor.year + (cursor.month == 12), cursor.month % 12 + 1, 1)
        chunks.append((cursor, min(next_month, end_exclusive)))
        cursor = next_month

    def read(chunk_start: date, chunk_end: date) -> list[dict[str, Any]]:
        filters = f"&transaction_date=gte.{chunk_start.isoformat()}&transaction_date=lt.{chunk_end.isoformat()}"
        return _read_all(client, "transactions", "id,transaction_date,amount,type,category_id", "transaction_date", filters)

    rows: list[dict[str, Any]] = []
    for part in _in_parallel(*(lambda a=a, b=b: read(a, b) for a, b in chunks)):
        rows.extend(part)
    return rows


def _budget_rules(budget_rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], list[BudgetRule]]:
    budget_rows = [row for row in budget_rows if row.get("categories")]
    rules = [
        BudgetRule(
            id=str(row["id"]),
            category_id=_category_id(row),
            amount=_decimal(row["amount"]),
            period=row["period"],
            start_date=date.fromisoformat(row["start_date"]),
            end_date=date.fromisoformat(row["end_date"]) if row.get("end_date") else None,
        )
        for row in budget_rows
    ]
    return budget_rows, rules


def _evaluate_budgets(
    context: DateContext,
    transaction_rows: list[dict[str, Any]],
    budget_rows: list[dict[str, Any]],
):
    budget_rows, rules = _budget_rules(budget_rows)
    entries = [
        Entry(_category_id(row), date.fromisoformat(row["transaction_date"]), _decimal(row["amount"]), row["type"])
        for row in transaction_rows
    ]
    results, summary = evaluate(context, rules, entries)
    items = [_budget_item(row, result) for row, result in zip(budget_rows, results)]
    return items, summary


def _budget_base(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "category": _category_name(row.get("categories")),
        "amount": _money(row["amount"]),
        "period": row["period"],
        "start_date": row["start_date"],
        "end_date": row.get("end_date"),
    }


def _budget_item(row: dict[str, Any], result) -> dict[str, Any]:
    window = result.window
    return {
        **_budget_base(row),
        "active": result.active,
        "period_start": window.start.isoformat() if window else None,
        "period_end": (window.end_exclusive - timedelta(days=1)).isoformat() if window else None,
        "spent": format_canonical(result.spent),
        "remaining": format_canonical(result.remaining),
        "spent_after_today": format_canonical(result.spent_after_today),
    }


def _summary_payload(summary) -> dict[str, Any]:
    return {
        "income": format_canonical(summary.income),
        "expenses": format_canonical(summary.expenses),
        "monthly_budget_total": format_canonical(summary.monthly_budget_total),
        "monthly_budget_spent": format_canonical(summary.monthly_budget_spent),
        "left_to_spend": format_canonical(summary.left_to_spend),
        "spent_outside_budgets": format_canonical(summary.spent_outside_budgets),
        "overlapping_budget_ids": list(summary.overlapping_budget_ids),
    }


def _rows_for_context(client: SupabaseRestClient, context: DateContext):
    """Rows needed for one viewed month (BUG-009).

    Round 1, in parallel: every budget, and the viewed month's transactions.
    Round 2, only if an active budget's window reaches outside the month
    (weekly across a month boundary, yearly, custom): the missing date ranges.
    Returns (month rows, rows needed for budget evaluation, budget rows).
    """
    month = month_window(context.selected_month)
    month_rows, budget_rows = _in_parallel(
        lambda: list_transactions(client, month.start, month.end_exclusive), lambda: list_budgets(client),
    )
    _, rules = _budget_rules(budget_rows)
    windows = [window for window in (budget_window(context, rule) for rule in rules) if window is not None]
    start = min([month.start, *(window.start for window in windows)])
    end = max([month.end_exclusive, *(window.end_exclusive for window in windows)])
    extra_ranges = [(a, b) for a, b in ((start, month.start), (month.end_exclusive, end)) if a < b]
    extra_rows: list[dict[str, Any]] = []
    for a, b in extra_ranges:
        extra_rows.extend(_evaluation_rows(client, a, b))
    return month_rows, month_rows + extra_rows, budget_rows


def _transaction_payload(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [
        {
            "id": row["id"],
            "date": row["transaction_date"],
            "category": _category_name(row.get("categories")),
            "amount": _money(row["amount"]),
            "note": row.get("note") or "",
            "type": row["type"],
        }
        for row in rows
    ]


def _dashboard_payload(
    context: DateContext,
    shown_rows: list[dict[str, Any]],
    evaluated_rows: list[dict[str, Any]],
    budget_rows: list[dict[str, Any]],
) -> dict[str, Any]:
    items, summary = _evaluate_budgets(context, evaluated_rows, budget_rows)
    return {
        "config": {
            "currency": "₹",
            "month": context.selected_month,
            "monthlyBudget": format_canonical(summary.monthly_budget_total),
            # Legacy map: active monthly budgets only (first per category).
            "budgets": {
                item["category"]: item["amount"]
                for item in reversed(items)
                if item["period"] == "monthly" and item["active"]
            },
            "budgetItems": items,
            "summary": _summary_payload(summary),
        },
        "transactions": _transaction_payload(shown_rows),
    }


def dashboard_data(client: SupabaseRestClient, context: DateContext) -> dict[str, Any]:
    """The viewed month: its transactions, and budget figures for that month."""
    month_rows, evaluated_rows, budget_rows = _rows_for_context(client, context)
    return _dashboard_payload(context, month_rows, evaluated_rows, budget_rows)


def budget_payload(client: SupabaseRestClient, context: DateContext) -> dict[str, Any]:
    _, evaluated_rows, budget_rows = _rows_for_context(client, context)
    items, _ = _evaluate_budgets(context, evaluated_rows, budget_rows)
    return {"budgets": items}


def _find_category(client: SupabaseRestClient, name: str, txn_type: str) -> dict[str, Any]:
    normalized = name.strip().lower()
    for category in list_categories(client):
        if str(category.get("name", "")).lower() == normalized and category.get("type") == txn_type:
            return category

    raise HTTPException(status_code=422, detail="Invalid transaction category")


def _is_same_transaction(row: dict[str, Any], payload: dict[str, Any]) -> bool:
    return (
        _money(row["amount"]) == payload["amount"]
        and str(row["category_id"]) == str(payload["category_id"])
        and row["type"] == payload["type"]
        and row["transaction_date"] == payload["transaction_date"]
        and (row.get("note") or "") == payload["note"]
    )


def _confirm_already_saved(client: SupabaseRestClient, payload: dict[str, Any]) -> None:
    """An id is already taken: succeed only if it holds this user's identical entry.

    RLS limits the read to the user's own rows, so an id that belongs to someone
    else looks the same as a changed entry and reveals nothing.
    """
    rows = _json(client.request(
        "GET",
        f"transactions?select=id,amount,type,transaction_date,note,category_id&id=eq.{quote(payload['id'])}&limit=1",
    ))
    if not rows or not _is_same_transaction(rows[0], payload):
        raise HTTPException(status_code=409, detail=TRANSACTION_ID_CONFLICT_DETAIL)


def create_transaction(client: SupabaseRestClient, transaction: TransactionCreate) -> dict[str, Any]:
    """Add one transaction. With a client id, repeating the request is safe.

    The primary key decides: the database accepts an id once, also when two
    identical requests race, so no lock or extra table is needed. `created` is
    false when this id was already stored, so the caller can say nothing was added.
    """
    category = _find_category(client, transaction.category, transaction.type)
    payload = {
        "user_id": client.user.user_id,
        "category_id": category["id"],
        "amount": format_canonical(transaction.amount),
        "type": transaction.type,
        "transaction_date": transaction.date.isoformat(),
        "note": transaction.note or transaction.category,
    }
    if transaction.id is not None:
        payload["id"] = str(transaction.id)
    try:
        client.request(
            "POST",
            "transactions",
            headers={"Content-Type": "application/json", "Prefer": "return=minimal"},
            json=payload,
        )
    except DuplicateRecord:
        if transaction.id is None:
            raise
        _confirm_already_saved(client, payload)
        return {"status": "success", "created": False}
    return {"status": "success", "created": True}


def create_budget(client: SupabaseRestClient, budget: BudgetCreate) -> dict[str, Any]:
    category = _find_category(client, budget.category, "expense")
    response = client.request(
        "POST",
        "budgets?select=id,amount,period,start_date,end_date,categories(id,name,type)",
        headers={"Content-Type": "application/json", "Prefer": "return=representation"},
        json={
            "user_id": client.user.user_id,
            "category_id": category["id"],
            "amount": format_canonical(budget.amount),
            "period": budget.period,
            "start_date": budget.start_date.isoformat(),
            "end_date": budget.end_date.isoformat() if budget.end_date else None,
        },
    )
    return _budget_base(_affected_rows(response)[0])


def update_budget(client: SupabaseRestClient, budget_id: str, budget: BudgetUpdate) -> dict[str, Any]:
    payload: dict[str, Any] = {}
    if budget.amount is not None:
        payload["amount"] = format_canonical(budget.amount)
    if budget.period is not None:
        payload["period"] = budget.period
    if budget.start_date is not None:
        payload["start_date"] = budget.start_date.isoformat()
    if "end_date" in budget.model_fields_set:
        payload["end_date"] = budget.end_date.isoformat() if budget.end_date else None
    if budget.category is not None:
        payload["category_id"] = _find_category(client, budget.category, "expense")["id"]

    if not payload:
        existing = _json(client.request(
            "GET",
            f"budgets?select=id,amount,period,start_date,end_date,categories(id,name,type)&id=eq.{quote(budget_id)}&limit=1",
        ))
        return _budget_base(_require_rows(existing, "Budget not found")[0])

    response = client.request(
        "PATCH",
        f"budgets?id=eq.{quote(budget_id)}&select=id,amount,period,start_date,end_date,categories(id,name,type)",
        headers={"Content-Type": "application/json", "Prefer": "return=representation"},
        json=payload,
    )
    return _budget_base(_affected_rows(response, "Budget not found")[0])


def delete_budget(client: SupabaseRestClient, budget_id: str) -> dict[str, str]:
    response = client.request(
        "DELETE",
        f"budgets?id=eq.{quote(budget_id)}&select=id",
        headers={"Prefer": "return=representation"},
    )
    _affected_rows(response, "Budget not found")
    return {"status": "success"}


def update_transaction(client: SupabaseRestClient, transaction_id: str, transaction: TransactionUpdate) -> dict[str, str]:
    payload: dict[str, Any] = {}
    if transaction.amount is not None:
        payload["amount"] = format_canonical(transaction.amount)
    if transaction.date is not None:
        payload["transaction_date"] = transaction.date.isoformat()
    if transaction.note is not None:
        payload["note"] = transaction.note
    if transaction.type is not None:
        payload["type"] = transaction.type
    if transaction.category is not None:
        txn_type = transaction.type
        if txn_type is None:
            existing = _json(client.request(
                "GET",
                f"transactions?select=type&id=eq.{quote(transaction_id)}&limit=1",
            ))
            if not existing:
                raise HTTPException(status_code=404, detail="Transaction not found")
            txn_type = existing[0]["type"]
        payload["category_id"] = _find_category(client, transaction.category, txn_type)["id"]

    if not payload:
        return {"status": "success"}

    response = client.request(
        "PATCH",
        f"transactions?id=eq.{quote(transaction_id)}&select=id",
        headers={"Content-Type": "application/json", "Prefer": "return=representation"},
        json=payload,
    )
    _affected_rows(response)
    return {"status": "success"}


def delete_transaction(client: SupabaseRestClient, transaction_id: str) -> dict[str, str]:
    response = client.request(
        "DELETE",
        f"transactions?id=eq.{quote(transaction_id)}&select=id",
        headers={"Prefer": "return=representation"},
    )
    _affected_rows(response)
    return {"status": "success"}


def export_csv(client: SupabaseRestClient, context: DateContext) -> str:
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["ID", "Date", "Category", "Amount", "Note", "Type"])
    # Every transaction, not only the viewed month.
    for txn in _transaction_payload(list_transactions(client)):
        writer.writerow([txn["id"], txn["date"], txn["category"], txn["amount"], txn["note"], txn["type"]])
    return output.getvalue()


def backup_json(client: SupabaseRestClient, context: DateContext) -> dict[str, Any]:
    """Every transaction and budget, with budget figures for the given month."""
    transaction_rows, budget_rows = _in_parallel(lambda: list_transactions(client), lambda: list_budgets(client))
    return _dashboard_payload(context, transaction_rows, transaction_rows, budget_rows)
