"""DATA-001: list reads must return every row despite PostgREST's row cap.

A small in-memory PostgREST stand-in applies the real semantics the reader
depends on: a server-side row cap (max_rows), ordering, the keyset `or=`
filter, `limit`, and `Content-Range` with an exact count when asked.
All data is synthetic; no network is used.
"""
from __future__ import annotations

import logging
import re
from urllib.parse import parse_qs, unquote, urlsplit

import pytest
from fastapi import HTTPException

from backend.api import app
from backend.auth import AuthenticatedUser, get_current_user
from backend.postgres import financial

USER = AuthenticatedUser(user_id="user-a", email="a@example.test", claims={"sub": "user-a"}, access_token="token-a")
FOOD = {"id": "cat-food", "name": "Food", "type": "expense"}


class Response:
    def __init__(self, data, headers):
        self.status_code = 200
        self._data = data
        self.headers = headers

    def json(self):
        return self._data


class FakePostgrest:
    """Just enough PostgREST: max_rows cap, order desc, limit, keyset or=, counts."""

    def __init__(self, tables: dict[str, list[dict]], max_rows: int | None = 1000, send_count: bool = True):
        self.tables = tables
        self.max_rows = max_rows
        self.send_count = send_count
        self.calls: list[dict] = []

    def __call__(self, method, url, headers=None, **kwargs):
        parts = urlsplit(url)
        table = parts.path.rsplit("/", 1)[-1]
        query = parse_qs(parts.query, keep_blank_values=True)
        self.calls.append({"table": table, "query": query, "headers": dict(headers or {})})
        order = query["order"][0].split(",")
        sort_column = order[0].split(".")[0]
        assert order == [f"{sort_column}.desc", "id.desc"], "reads must use a stable total order"
        rows = sorted(self.tables[table], key=lambda r: (r[sort_column], r["id"]), reverse=True)
        if "or" in query:
            match = re.fullmatch(
                rf"\({sort_column}\.lt\.([^,]+),and\({sort_column}\.eq\.([^,]+),id\.lt\.([^)]+)\)\)",
                query["or"][0],
            )
            assert match, query["or"][0]
            value, same, last_id = (unquote(g) for g in match.groups())
            assert value == same
            rows = [r for r in rows if r[sort_column] < value or (r[sort_column] == value and r["id"] < last_id)]
        limit = int(query["limit"][0])
        cap = min(limit, self.max_rows) if self.max_rows else limit
        page = rows[:cap]
        response_headers = {}
        if self.send_count and (headers or {}).get("Prefer") == "count=exact":
            total = len(self.tables[table])
            response_headers["Content-Range"] = f"0-{len(page) - 1}/{total}" if page else f"*/{total}"
        return Response(page, response_headers)


def transactions(count: int, *, amount: str = "1.00", month: str = "2026-12") -> list[dict]:
    # Many rows share a date, so the id tie-breaker is what keeps pages exact.
    return [{
        "id": f"txn-{i:06d}",
        "transaction_date": f"{month}-{(i % 28) + 1:02d}",
        "amount": amount,
        "note": "synthetic",
        "type": "expense",
        "categories": FOOD,
    } for i in range(count)]


@pytest.fixture()
def storage(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:56000")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "local-anon-key")

    def install(fake: FakePostgrest) -> financial.SupabaseRestClient:
        monkeypatch.setattr("backend.postgres.financial.requests.request", fake)
        return financial.get_financial_client(USER)

    return install


@pytest.mark.parametrize("count,max_rows,expected_calls", [
    (0, 1000, 1), (1, 1000, 1), (999, 1000, 1), (1000, 1000, 1),
    (1001, 1000, 2), (2500, 1000, 3), (10_000, 1000, 10),
    (900, 400, 3),  # a hosted cap lower than PAGE_SIZE still yields every row
])
def test_list_transactions_returns_every_row(storage, count, max_rows, expected_calls):
    fake = FakePostgrest({"transactions": transactions(count)}, max_rows=max_rows)
    rows = financial.list_transactions(storage(fake))

    expected = sorted(transactions(count), key=lambda r: (r["transaction_date"], r["id"]), reverse=True)
    assert [r["id"] for r in rows] == [r["id"] for r in expected]
    assert len(fake.calls) == expected_calls
    assert fake.calls[0]["headers"].get("Prefer") == "count=exact"
    assert all("Prefer" not in call["headers"] for call in fake.calls[1:])
    assert all(call["headers"]["Authorization"] == "Bearer token-a" for call in fake.calls)


def test_without_a_count_header_reading_stops_at_an_empty_page(storage):
    fake = FakePostgrest({"transactions": transactions(2000)}, send_count=False)
    rows = financial.list_transactions(storage(fake))
    assert len(rows) == 2000
    assert len(fake.calls) == 3  # 1000 + 1000 + empty


def test_budgets_are_paged_by_start_date(storage):
    budgets = [{"id": f"b-{i:05d}", "amount": "10.00", "period": "monthly", "start_date": f"2026-{(i % 12) + 1:02d}-01",
                "end_date": None, "categories": FOOD} for i in range(1500)]
    fake = FakePostgrest({"budgets": budgets})
    rows = financial.list_budgets(storage(fake))
    assert len(rows) == 1500 and len({r["id"] for r in rows}) == 1500
    assert fake.calls[0]["query"]["order"] == ["start_date.desc,id.desc"]


@pytest.mark.parametrize("bad_row", [
    {"transaction_date": "2026-12-01"},                 # no id
    {"id": "txn-x"},                                    # no sort value
    {"id": 7, "transaction_date": "2026-12-01"},        # wrong id type
])
def test_malformed_rows_fail_as_storage_errors(storage, caplog, bad_row):
    fake = FakePostgrest({"transactions": []})
    fake_call = fake.__call__

    def respond(method, url, headers=None, **kwargs):
        fake_call(method, url, headers=headers, **kwargs)
        return Response([bad_row], {"Content-Range": "0-0/1"})

    client = storage(respond)
    with caplog.at_level(logging.WARNING), pytest.raises(HTTPException) as caught:
        financial.list_transactions(client)
    assert caught.value.status_code == 502
    assert "reason=pagination_error" in caplog.text


def test_a_repeated_row_fails_instead_of_double_counting(storage):
    row = transactions(1)[0]
    pages = iter([[row], [row]])
    client = storage(lambda method, url, headers=None, **kw: Response(next(pages), {"Content-Range": "0-0/5"}))
    with pytest.raises(HTTPException) as caught:
        financial.list_transactions(client)
    assert caught.value.status_code == 502


def test_runaway_reads_are_bounded(storage, monkeypatch):
    monkeypatch.setattr(financial, "MAX_LIST_ROWS", 1500)
    fake = FakePostgrest({"transactions": transactions(3000)})
    with pytest.raises(HTTPException) as caught:
        financial.list_transactions(storage(fake))
    assert caught.value.status_code == 502


def test_dashboard_export_and_backup_include_rows_beyond_the_cap(storage):
    from fastapi.testclient import TestClient

    fake = FakePostgrest({"transactions": transactions(2500, amount="1.10"), "budgets": [{
        "id": "b-food", "amount": "5000.00", "period": "monthly", "start_date": "2026-01-01",
        "end_date": None, "categories": FOOD}]})
    storage(fake)
    app.dependency_overrides[get_current_user] = lambda: USER
    try:
        client = TestClient(app)
        params = {"month": "2026-12", "today": "2026-12-28"}
        data = client.get("/api/secure/data", params=params, headers={"Authorization": "Bearer token-a"}).json()
        assert len(data["transactions"]) == 2500
        assert data["config"]["summary"]["expenses"] == "2750.00"           # 2500 x 1.10, exact
        assert data["config"]["budgetItems"][0]["spent"] == "2750.00"
        assert data["config"]["budgetItems"][0]["remaining"] == "2250.00"

        csv_text = client.get("/api/secure/export", params=params, headers={"Authorization": "Bearer token-a"}).text
        assert len(csv_text.strip().splitlines()) == 2501                    # header + every row
        backup = client.get("/api/secure/backup", params=params, headers={"Authorization": "Bearer token-a"}).json()
        assert len(backup["transactions"]) == 2500
    finally:
        app.dependency_overrides.clear()
