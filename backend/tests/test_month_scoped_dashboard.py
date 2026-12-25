"""BUG-009: the dashboard reads only the viewed month (plus the date ranges that
active weekly/yearly/custom budgets need) and must give exactly the same figures
as evaluating the full history. Export and backup still contain everything.

An in-memory PostgREST stand-in applies the filters the reader uses:
transaction_date gte/lt, ordering, limit/max_rows, the keyset `or=`, and exact
counts of the filtered rows. All data is synthetic and seeded.
"""
from __future__ import annotations

import csv
import io
import random
import re
from datetime import date, timedelta
from urllib.parse import parse_qs, unquote, urlsplit

import pytest

from backend.accounting.dates import parse_context
from backend.auth import AuthenticatedUser
from backend.postgres import financial

USER = AuthenticatedUser(user_id="user-a", email="a@example.test", claims={"sub": "user-a"}, access_token="token-a")
CATEGORIES = [{"id": f"cat-{name}", "name": name.title(), "type": "expense"} for name in ("food", "travel", "bills", "fun")]
SALARY = {"id": "cat-salary", "name": "Salary", "type": "income"}


class Response:
    def __init__(self, data, headers):
        self.status_code = 200
        self._data = data
        self.headers = headers

    def json(self):
        return self._data


class FakePostgrest:
    def __init__(self, transactions, budgets, max_rows=1000):
        self.tables = {"transactions": transactions, "budgets": budgets}
        self.max_rows = max_rows
        self.calls: list[dict] = []

    @staticmethod
    def _project(row, select):
        """Return only the selected columns, like PostgREST (embedded categories(...) included)."""
        out = {}
        for token in re.findall(r"\w+\([^)]*\)|\w+", select):
            name = token.split("(")[0]
            if name in row:
                out[name] = row[name]
        return out

    def __call__(self, method, url, headers=None, **kwargs):
        parts = urlsplit(url)
        table = parts.path.rsplit("/", 1)[-1]
        query = parse_qs(parts.query, keep_blank_values=True)
        order = query["order"][0].split(",")
        sort_column = order[0].split(".")[0]
        rows = list(self.tables[table])
        ranges = []
        for spec in query.get("transaction_date", []):
            op, value = spec.split(".", 1)
            ranges.append((op, value))
            rows = [r for r in rows if (r["transaction_date"] >= value if op == "gte" else r["transaction_date"] < value)]
        filtered_total = len(rows)
        rows.sort(key=lambda r: (r[sort_column], r["id"]), reverse=True)
        if "or" in query:
            match = re.fullmatch(rf"\({sort_column}\.lt\.([^,]+),and\({sort_column}\.eq\.([^,]+),id\.lt\.([^)]+)\)\)", query["or"][0])
            value, _, last_id = (unquote(g) for g in match.groups())
            rows = [r for r in rows if r[sort_column] < value or (r[sort_column] == value and r["id"] < last_id)]
        page = [self._project(r, query["select"][0]) for r in rows[:min(int(query["limit"][0]), self.max_rows)]]
        self.calls.append({"table": table, "ranges": ranges, "first_page": "or" not in query,
                           "lean": "note" not in query["select"][0]})
        response_headers = {}
        if (headers or {}).get("Prefer") == "count=exact":
            response_headers["Content-Range"] = f"0-{len(page) - 1}/{filtered_total}" if page else f"*/{filtered_total}"
        return Response(page, response_headers)


def synthetic_history(seed: int, count: int = 1500):
    rng = random.Random(seed)
    start = date(2024, 1, 1)
    transactions = []
    for i in range(count):
        day = start + timedelta(days=rng.randrange(0, 365 * 3 + 120))
        income = rng.random() < 0.07
        category = SALARY if income else rng.choice(CATEGORIES)
        transactions.append({
            "id": f"t-{i:06d}", "transaction_date": day.isoformat(), "amount": f"{rng.randint(1, 900000) / 100:.2f}",
            "note": "synthetic", "type": category["type"], "categories": category, "category_id": category["id"],
        })
    cat = {c["name"].lower(): c for c in CATEGORIES}
    budgets = [
        {"id": "b-food-monthly", "amount": "8000.00", "period": "monthly", "start_date": "2024-01-01", "end_date": None, "categories": cat["food"]},
        {"id": "b-travel-weekly", "amount": "1500.00", "period": "weekly", "start_date": "2024-03-01", "end_date": None, "categories": cat["travel"]},
        {"id": "b-fun-yearly", "amount": "40000.00", "period": "yearly", "start_date": "2025-01-01", "end_date": None, "categories": cat["fun"]},
        {"id": "b-bills-custom", "amount": "90000.00", "period": "custom", "start_date": "2025-06-15", "end_date": "2026-03-10", "categories": cat["bills"]},
        {"id": "b-food-ended", "amount": "100.00", "period": "monthly", "start_date": "2024-01-01", "end_date": "2024-06-30", "categories": cat["food"]},
        {"id": "b-travel-future", "amount": "999.00", "period": "monthly", "start_date": "2027-03-01", "end_date": None, "categories": cat["travel"]},
    ]
    return transactions, budgets


@pytest.fixture()
def storage(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:56000")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "local-anon-key")

    def install(fake):
        monkeypatch.setattr("backend.postgres.financial._send", fake)
        return financial.get_financial_client(USER)

    return install


def full_history_reference(transactions, budgets, context):
    month = context.selected_month
    month_rows = [r for r in transactions if r["transaction_date"].startswith(month)]
    month_rows.sort(key=lambda r: (r["transaction_date"], r["id"]), reverse=True)
    # Budgets in the order the reader returns them (start_date desc, id desc).
    ordered_budgets = sorted(budgets, key=lambda r: (r["start_date"], r["id"]), reverse=True)
    return financial._dashboard_payload(context, month_rows, transactions, ordered_budgets)


CONTEXTS = [
    ("2026-12", "2026-12-19"), ("2026-12", "2026-12-02"), ("2026-11", "2026-12-19"), ("2026-03", "2026-12-19"),
    ("2026-03", "2026-03-01"), ("2025-06", "2025-06-30"), ("2025-01", "2025-01-01"), ("2024-02", "2026-12-19"),
    ("2027-03", "2026-12-19"), ("2026-02", "2026-02-28"), ("2025-12", "2025-12-31"), ("2026-06", "2026-06-15"),
]


@pytest.mark.parametrize("seed", [1, 2, 3])
@pytest.mark.parametrize("month,today", CONTEXTS)
def test_month_scoped_dashboard_equals_full_history(storage, seed, month, today):
    transactions, budgets = synthetic_history(seed)
    context = parse_context(month, today)
    fake = FakePostgrest(transactions, budgets)
    result = financial.dashboard_data(storage(fake), context)
    expected = full_history_reference(transactions, budgets, context)

    assert result["config"] == expected["config"]
    assert result["transactions"] == expected["transactions"]
    assert all(t["date"].startswith(month) for t in result["transactions"])
    # Never the whole history in one unbounded read.
    assert all(call["ranges"] for call in fake.calls if call["table"] == "transactions")
    # Extra-range reads are lean and at most one calendar month each.
    for call in fake.calls:
        if call["table"] == "transactions" and call["lean"]:
            lo = date.fromisoformat(call["ranges"][0][1]); hi = date.fromisoformat(call["ranges"][1][1])
            assert (hi - lo).days <= 31


def test_monthly_only_budgets_need_one_round_and_only_the_month(storage):
    transactions, _ = synthetic_history(7)
    budgets = [{"id": "b-food", "amount": "8000.00", "period": "monthly", "start_date": "2024-01-01", "end_date": None,
                "categories": CATEGORIES[0]}]
    fake = FakePostgrest(transactions, budgets)
    financial.dashboard_data(storage(fake), parse_context("2026-12", "2026-12-19"))
    tx_calls = [c for c in fake.calls if c["table"] == "transactions"]
    assert tx_calls == [{"table": "transactions", "ranges": [("gte", "2026-12-01"), ("lt", "2027-01-01")], "first_page": True, "lean": False}]
    assert [c["table"] for c in fake.calls].count("budgets") == 1


def test_a_week_crossing_the_month_start_fetches_only_the_missing_days(storage):
    transactions, _ = synthetic_history(8)
    budgets = [{"id": "b-weekly", "amount": "500.00", "period": "weekly", "start_date": "2024-01-01", "end_date": None,
                "categories": CATEGORIES[1]}]
    fake = FakePostgrest(transactions, budgets)
    # 2026-12-02 is a Wednesday: its Monday-Sunday week starts on 2026-11-30.
    financial.dashboard_data(storage(fake), parse_context("2026-12", "2026-12-02"))
    ranges = [c["ranges"] for c in fake.calls if c["table"] == "transactions" and c["first_page"]]
    assert [("gte", "2026-11-30"), ("lt", "2026-12-01")] in ranges
    assert len(ranges) == 2


def test_budgets_endpoint_matches_full_history(storage):
    transactions, budgets = synthetic_history(4)
    context = parse_context("2026-01", "2026-12-19")
    result = financial.budget_payload(storage(FakePostgrest(transactions, budgets)), context)
    assert result["budgets"] == full_history_reference(transactions, budgets, context)["config"]["budgetItems"]


def test_export_and_backup_still_contain_every_transaction(storage):
    transactions, budgets = synthetic_history(5, count=2600)
    client = storage(FakePostgrest(transactions, budgets))
    context = parse_context("2026-12", "2026-12-19")
    rows = list(csv.reader(io.StringIO(financial.export_csv(client, context))))
    assert len(rows) == 1 + len(transactions)
    assert {r[0] for r in rows[1:]} == {t["id"] for t in transactions}
    backup = financial.backup_json(client, context)
    assert len(backup["transactions"]) == len(transactions)
    assert backup["config"] == full_history_reference(transactions, budgets, context)["config"]


@pytest.mark.parametrize("end_date", [None, "2099-12-31"])
def test_a_stored_budget_without_an_end_still_loads(monkeypatch, end_date):
    """BUG-041: reading month by month ran past the last calendar year and failed."""
    days = [date(2026, 11, 30), date(2026, 12, 5), date(2027, 3, 1), date(2045, 6, 1)]
    transactions = [{"id": f"t{i}", "transaction_date": day.isoformat(), "amount": "10", "note": "", "type": "expense",
                     "categories": CATEGORIES[0], "category_id": "cat-food"} for i, day in enumerate(days)]
    budget = {"id": "b", "amount": "100", "period": "custom", "start_date": "2026-12-01", "end_date": end_date, "categories": CATEGORIES[0]}
    store = FakePostgrest(transactions, [budget])
    monkeypatch.setattr(financial, "_send", store)
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:56000")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "synthetic-anon-key")
    result = financial.dashboard_data(financial.get_financial_client(USER), parse_context("2026-12", "2026-12-25"))
    assert result["config"]["budgetItems"][0]["spent"] == "30.00"
    assert len(store.calls) == 3
