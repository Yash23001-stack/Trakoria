import logging
from types import SimpleNamespace

import pytest
import requests

from backend.postgres.financial import _log_storage_failure
from backend.api import app
from backend.auth import AuthenticatedUser, get_current_user


def user(user_id: str, email: str, token: str) -> AuthenticatedUser:
    return AuthenticatedUser(user_id=user_id, email=email, claims={"sub": user_id}, access_token=token)


class MockResponse:
    def __init__(self, status_code=200, data=None, text="", json_error: Exception | None = None, headers=None):
        self.status_code = status_code
        self._data = data if data is not None else []
        self.text = text
        self._json_error = json_error
        if headers is None:
            # Like PostgREST answering Prefer: count=exact for a complete result.
            count = len(self._data) if isinstance(self._data, list) else 0
            headers = {"Content-Range": f"0-{count - 1}/{count}" if count else "*/0"}
        self.headers = headers

    def json(self):
        if self._json_error:
            raise self._json_error
        return self._data


def configure(client, monkeypatch, current_user: AuthenticatedUser, responses: list[MockResponse | Exception]):
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:56000")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "local-anon-key")
    app.dependency_overrides[get_current_user] = lambda: current_user
    calls = []

    def fake_request(method, url, **kwargs):
        calls.append(SimpleNamespace(method=method, url=url, kwargs=kwargs))
        response = responses.pop(0)
        if isinstance(response, Exception):
            raise response
        return response

    monkeypatch.setattr("backend.postgres.financial._send", fake_request)
    return calls


@pytest.fixture(autouse=True)
def sequential_reads(monkeypatch):
    # Responses here are scripted in call order (transactions, then budgets),
    # so run the dashboard's parallel reads in order. Concurrency itself is
    # covered in test_financial_connections.py.
    monkeypatch.setattr("backend.postgres.financial._in_parallel", lambda *calls: [call() for call in calls])


def teardown_function():
    app.dependency_overrides.clear()


def test_secure_dashboard_uses_bearer_token_and_returns_user_scoped_postgrest_rows(client, monkeypatch):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(data=[{
            "id": "txn-a",
            "transaction_date": "2026-10-07",
            "amount": "100.50",
            "note": "A row",
            "type": "expense",
            "categories": {"id": "cat-a", "name": "Food", "type": "expense"},
        }]),
        MockResponse(data=[{
            "id": "budget-a",
            "amount": "6000",
            "period": "monthly",
            "start_date": "2026-10-01",
            "end_date": None,
            "categories": {"id": "cat-a", "name": "Food", "type": "expense"},
        }]),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 200
    assert response.json()["transactions"] == [{
        "id": "txn-a",
        "date": "2026-10-07",
        "category": "food",
        "amount": "100.50",
        "note": "A row",
        "type": "expense",
    }]
    assert response.json()["config"]["budgets"] == {"food": "6000.00"}
    assert calls[0].kwargs["headers"]["Authorization"] == "Bearer token-a"
    assert calls[0].kwargs["headers"]["apikey"] == "local-anon-key"


def test_secure_create_derives_owner_from_verified_identity(client, monkeypatch):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(data=[{"id": "cat-a", "name": "Food", "type": "expense"}]),
        MockResponse(status_code=201, data=[]),
    ])

    response = client.post("/api/secure/transactions", json={
        "type": "expense",
        "category": "food",
        "amount": 100,
        "date": "2026-10-07",
        "note": "Lunch",
        "user_id": "forged-user-b",
    })

    assert response.status_code == 200
    assert calls[1].kwargs["json"]["user_id"] == "user-a"
    assert "forged-user-b" not in str(calls[1].kwargs["json"])


def test_secure_delete_uses_rls_enforced_postgrest_request(client, monkeypatch):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=200, data=[{"id": "txn-a"}]),
    ])

    response = client.delete("/api/secure/transactions/txn-a")

    assert response.status_code == 200
    assert calls[0].method == "DELETE"
    assert "transactions?id=eq.txn-a" in calls[0].url
    assert "select=id" in calls[0].url
    assert calls[0].kwargs["headers"]["Authorization"] == "Bearer token-a"
    assert calls[0].kwargs["headers"]["Prefer"] == "return=representation"


def test_secure_delete_denies_when_rls_hides_the_transaction(client, monkeypatch):
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=200, data=[]),
    ])

    response = client.delete("/api/secure/transactions/txn-b")

    assert response.status_code == 404
    assert response.json()["detail"] == "Transaction not found"


def test_secure_update_denies_when_rls_hides_the_transaction(client, monkeypatch):
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=200, data=[]),
    ])

    response = client.patch("/api/secure/transactions/txn-b", json={"note": "Stolen"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Transaction not found"


def test_secure_budget_crud_derives_owner_and_uses_rls_enforced_requests(client, monkeypatch):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(data=[{"id": "cat-a", "name": "Food", "type": "expense"}]),
        MockResponse(status_code=201, data=[{
            "id": "budget-a",
            "amount": "1000",
            "period": "monthly",
            "start_date": "2026-10-01",
            "end_date": None,
            "categories": {"id": "cat-a", "name": "Food", "type": "expense"},
        }]),
        MockResponse(status_code=200, data=[{
            "id": "budget-a",
            "amount": "1200",
            "period": "monthly",
            "start_date": "2026-10-01",
            "end_date": None,
            "categories": {"id": "cat-a", "name": "Food", "type": "expense"},
        }]),
        MockResponse(status_code=200, data=[{"id": "budget-a"}]),
    ])

    create_response = client.post("/api/secure/budgets", json={
        "category": "food",
        "amount": 1000,
        "period": "monthly",
        "start_date": "2026-10-01",
        "user_id": "forged-user-b",
    })
    update_response = client.patch("/api/secure/budgets/budget-a", json={"amount": 1200})
    delete_response = client.delete("/api/secure/budgets/budget-a")

    assert create_response.status_code == 200
    assert update_response.status_code == 200
    assert delete_response.status_code == 200
    assert calls[1].kwargs["json"]["user_id"] == "user-a"
    assert "forged-user-b" not in str(calls[1].kwargs["json"])
    assert calls[2].method == "PATCH"
    assert "budgets?id=eq.budget-a" in calls[2].url
    assert calls[3].method == "DELETE"
    assert calls[3].kwargs["headers"]["Authorization"] == "Bearer token-a"


def test_secure_budget_update_denies_when_rls_hides_budget(client, monkeypatch):
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=200, data=[]),
    ])

    response = client.patch("/api/secure/budgets/budget-b", json={"amount": 1200})

    assert response.status_code == 404
    assert response.json()["detail"] == "Budget not found"


def test_secure_export_contains_only_postgrest_rows(client, monkeypatch):
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(data=[{
            "id": "txn-a",
            "transaction_date": "2026-10-07",
            "amount": "100",
            "note": "A row",
            "type": "income",
            "categories": {"id": "cat-a", "name": "Salary", "type": "income"},
        }]),
        MockResponse(data=[]),
    ])

    response = client.get("/api/secure/export")

    assert response.status_code == 200
    assert "txn-a" in response.text
    assert "Salary".lower() in response.text


def test_secure_api_fails_closed_when_postgrest_fails(client, monkeypatch):
    # BUG-019: there is no legacy store left to fall back to; a storage failure is a 502.
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=503, data={"message": "unavailable"}),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 502
    assert response.json() == {"detail": "Supabase financial storage request failed."}


@pytest.mark.parametrize("upstream_status", [401, 403])
def test_secure_dashboard_logs_upstream_auth_errors_without_leaking_secrets(
    client,
    monkeypatch,
    caplog,
    upstream_status,
):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(
            status_code=upstream_status,
            data={
                "code": "PGRST301",
                "message": "Bearer token-a rejected for a@example.com",
            },
        ),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 502
    assert response.json()["detail"] == "Supabase financial storage request failed."
    record = caplog.records[-1]
    assert record.upstream_status_code == upstream_status
    assert record.upstream_error_code == "PGRST301"
    assert not hasattr(record, "upstream_error_message")
    assert record.upstream_path == "transactions"
    assert "token-a" not in caplog.text
    assert "a@example.com" not in caplog.text
    assert "local-anon-key" not in caplog.text


@pytest.mark.parametrize(
    ("status_code", "error_code", "message"),
    [
        (404, "PGRST205", "Could not find the table public.transactions in the schema cache"),
        (400, "42703", "column transactions.transaction_date does not exist"),
    ],
)
def test_secure_dashboard_logs_schema_errors_but_keeps_generic_502(
    client,
    monkeypatch,
    caplog,
    status_code,
    error_code,
    message,
):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=status_code, data={"code": error_code, "message": message}),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 502
    assert response.json()["detail"] == "Supabase financial storage request failed."
    record = caplog.records[-1]
    assert record.upstream_status_code == status_code
    assert record.upstream_error_code == error_code
    assert not hasattr(record, "upstream_error_message")
    assert record.upstream_path == "transactions"


def test_secure_dashboard_logs_timeout_without_leaking_request_headers(client, monkeypatch, caplog):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        requests.Timeout("request timed out for token-a"),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 502
    assert response.json()["detail"] == "Supabase financial storage request failed."
    record = caplog.records[-1]
    assert record.upstream_status_code is None
    assert record.upstream_failure_reason == "timeout"
    assert record.upstream_exception_type == "Timeout"
    assert "token-a" not in caplog.text
    assert "Authorization" not in caplog.text
    assert "apikey" not in caplog.text


def test_secure_dashboard_rejects_and_logs_malformed_postgrest_json(client, monkeypatch, caplog):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=200, json_error=ValueError("not json")),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 502
    assert response.json()["detail"] == "Supabase financial storage request failed."
    record = caplog.records[-1]
    assert record.upstream_status_code == 200
    assert record.upstream_failure_reason == "malformed_json"
    assert record.upstream_path == "transactions"


def test_secure_dashboard_rejects_and_logs_unexpected_postgrest_json_shape(client, monkeypatch, caplog):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(status_code=200, data={"unexpected": "object"}),
    ])

    response = client.get("/api/secure/data")

    assert response.status_code == 502
    assert response.json()["detail"] == "Supabase financial storage request failed."
    record = caplog.records[-1]
    assert record.upstream_status_code == 200
    assert record.upstream_failure_reason == "unexpected_json_shape"
    assert record.upstream_path == "transactions"


def test_storage_warning_renders_only_allowlisted_diagnostics(caplog):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    sensitive = "private-user secret-key Bearer private-token private@example.com financial-note"
    _log_storage_failure(
        "get", f"/transactions/private-user?note=eq.{sensitive}#private-fragment",
        reason="http_error", status_code=403,
        response=MockResponse(status_code=403, data={
            "code": "42501", "message": sensitive, "details": sensitive,
        }),
        exc=requests.ConnectionError(sensitive),
    )
    record = caplog.records[-1]
    assert logging.Formatter("%(message)s").format(record) == (
        "Supabase financial storage request failed method=GET table=transactions "
        "status=403 code=42501 reason=http_error exception=ConnectionError"
    )
    assert record.upstream_path == "transactions"
    assert not hasattr(record, "upstream_error_message")
    for forbidden in ("private-user", "secret-key", "private-token", "private@example.com",
                      "financial-note", "private-fragment", "note=", "details"):
        assert forbidden not in repr(record.__dict__)


@pytest.mark.parametrize("path,expected", [
    ("budgets/private-id?user_id=eq.private-id", "budgets"),
    ("categories?select=private-data", "categories"),
    ("transactions#private-id", "transactions"),
    ("https://private-host/rest/v1/transactions?key=private-key", "unknown"),
    ("private-id/transactions", "unknown"),
    ("transactions\nprivate-data", "unknown"),
    (None, "unknown"),
])
def test_storage_warning_strips_paths(caplog, path, expected):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    _log_storage_failure("GET", path, reason="timeout")
    record = caplog.records[-1]
    assert record.upstream_path == expected
    assert "private" not in repr(record.__dict__)


@pytest.mark.parametrize("status,payload", [
    (None, None), (True, []), ("403", {"code": "private-key"}),
    (-1, {"code": ["42501"]}), (600, {"code": "TOKEN"}), ({}, {}), ([], {}),
])
def test_storage_warning_rejects_malformed_values(caplog, status, payload):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    unapproved_exception = type("private_exception_name", (Exception,), {})
    _log_storage_failure(
        ["GET"], {}, reason={"private-reason": True}, status_code=status,
        response=MockResponse(data=payload), exc=unapproved_exception("private-text"),
    )
    record = caplog.records[-1]
    assert record.getMessage() == (
        "Supabase financial storage request failed method=unknown table=unknown "
        "status=none code=none reason=unknown exception=none"
    )
    assert "private" not in repr(record.__dict__)


@pytest.mark.parametrize("json_error", [ValueError("private-body"), RuntimeError("private-body")])
def test_storage_warning_diagnostic_parsing_cannot_mask_failure(caplog, json_error):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    _log_storage_failure("GET", "budgets", reason="http_error", status_code=502,
                         response=MockResponse(json_error=json_error))
    record = caplog.records[-1]
    assert record.upstream_status_code == 502
    assert record.upstream_error_code is None
    assert "private-body" not in repr(record.__dict__)


def test_dashboard_second_read_failure_keeps_client_response(client, monkeypatch, caplog):
    caplog.set_level(logging.WARNING, logger="backend.postgres.financial")
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(data=[]),
        MockResponse(status_code=400, data={"code": "42703", "message": "private-upstream-text"}),
    ])
    response = client.get("/api/secure/data")
    assert response.status_code == 502
    assert response.json() == {"detail": "Supabase financial storage request failed."}
    assert [call.method for call in calls] == ["GET", "GET"]
    record = caplog.records[-1]
    assert record.upstream_path == "budgets"
    assert "table=budgets status=400 code=42703 reason=http_error exception=none" in record.getMessage()
    assert "private-upstream-text" not in repr(record.__dict__)



def _rows_for_window_test():
    food = {"id": "cat-food", "name": "Food", "type": "expense"}
    return [
        MockResponse(data=[
            {"id": "t-sep", "transaction_date": "2026-09-30", "amount": 500, "note": "", "type": "expense", "categories": food},
            {"id": "t-oct", "transaction_date": "2026-10-07", "amount": "100.10", "note": "", "type": "expense", "categories": food},
            {"id": "t-oct2", "transaction_date": "2026-10-31", "amount": 0.2, "note": "", "type": "expense", "categories": food},
            {"id": "t-inc", "transaction_date": "2026-10-01", "amount": "45000.00", "note": "", "type": "income",
             "categories": {"id": "cat-sal", "name": "Salary", "type": "income"}},
        ]),
        MockResponse(data=[{
            "id": "budget-food", "amount": "300", "period": "monthly",
            "start_date": "2026-09-01", "end_date": None, "categories": food,
        }]),
    ]


def test_secure_dashboard_budget_spend_respects_the_viewed_month(client, monkeypatch):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), _rows_for_window_test())

    response = client.get("/api/secure/data", params={"month": "2026-10", "today": "2026-12-19"})

    assert response.status_code == 200
    config = response.json()["config"]
    (item,) = config["budgetItems"]
    # Previously all-time category spend (600.30) was reported.
    assert item["spent"] == "100.30"
    assert item["remaining"] == "199.70"
    assert item["active"] is True
    assert (item["period_start"], item["period_end"]) == ("2026-10-01", "2026-10-31")
    assert item["spent_after_today"] == "0.00"
    assert config["month"] == "2026-10"
    assert config["summary"] == {
        "income": "45000.00",
        "expenses": "100.30",
        "monthly_budget_total": "300.00",
        "monthly_budget_spent": "100.30",
        "left_to_spend": "199.70",
        "spent_outside_budgets": "0.00",
        "overlapping_budget_ids": [],
    }
    assert all(isinstance(t["amount"], str) for t in response.json()["transactions"])
    assert calls[0].kwargs["headers"]["Authorization"] == "Bearer token-a"


def test_secure_budgets_endpoint_uses_the_same_rules(client, monkeypatch):
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), _rows_for_window_test())

    response = client.get("/api/secure/budgets", params={"month": "2026-09", "today": "2026-12-19"})

    assert response.status_code == 200
    assert response.json()["budgets"][0]["spent"] == "500.00"


@pytest.mark.parametrize("params", [
    {"month": "2026-10"},
    {"today": "2026-10-01"},
    {"month": "2026-13", "today": "2026-10-01"},
    {"month": "2026-10", "today": "19-12-2026"},
])
def test_secure_dashboard_rejects_incomplete_or_invalid_context(client, monkeypatch, params):
    configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [])

    response = client.get("/api/secure/data", params=params)

    assert response.status_code == 422


@pytest.mark.parametrize("amount,sent", [
    ("1300.50", "1300.50"),
    (100, "100.00"),
    (100.5, "100.50"),
    ("999999999.99", "999999999.99"),
])
def test_secure_create_sends_exact_canonical_amounts(client, monkeypatch, amount, sent):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [
        MockResponse(data=[{"id": "cat-a", "name": "Food", "type": "expense"}]),
        MockResponse(status_code=201, data=[]),
    ])

    response = client.post("/api/secure/transactions", json={
        "type": "expense", "category": "food", "amount": amount, "date": "2026-10-07",
    })

    assert response.status_code == 200
    assert calls[1].kwargs["json"]["amount"] == sent


@pytest.mark.parametrize("amount", [
    0, "0.00", -5, "0.001", 0.30000000000000004, "1000000000.00", "abc", "", True, "NaN", "Infinity", "1e3",
    "9" * 33, "1" * 100_000, " " * 70 + "1.00",
], ids=lambda value: repr(value)[:24])
def test_secure_writes_reject_inexact_or_out_of_range_amounts(client, monkeypatch, amount):
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [])

    txn = client.post("/api/secure/transactions", json={
        "type": "expense", "category": "food", "amount": amount, "date": "2026-10-07",
    })
    budget = client.post("/api/secure/budgets", json={
        "category": "food", "amount": amount, "period": "monthly", "start_date": "2026-10-01",
    })

    assert txn.status_code == 422
    assert budget.status_code == 422
    assert calls == []


CUSTOM = {"category": "food", "amount": "10", "period": "custom", "start_date": "2026-12-01"}


@pytest.mark.parametrize("method, path, body", [
    ("post", "/api/secure/budgets", CUSTOM),
    ("post", "/api/secure/budgets", {**CUSTOM, "end_date": None}),
    ("patch", "/api/secure/budgets/budget-a", {"period": "custom", "end_date": None}),
])
def test_a_custom_budget_needs_an_end_date(client, monkeypatch, method, path, body):
    """BUG-041: such a budget broke the account's dashboard."""
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [])
    assert getattr(client, method)(path, json=body).status_code == 422
    assert calls == []


@pytest.mark.parametrize("body, sent", [
    ({"end_date": None, "period": "monthly"}, {"period": "monthly", "end_date": None}),
    ({"end_date": "2026-12-31"}, {"end_date": "2026-12-31"}),
    ({"amount": "20"}, {"amount": "20.00"}),
])
def test_an_end_date_can_be_removed_and_is_otherwise_left_alone(client, monkeypatch, body, sent):
    """BUG-044: a cleared end date was ignored, so the budget still stopped on that day."""
    row = {"id": "budget-a", "amount": "20", "period": "monthly", "start_date": "2026-12-01", "end_date": None,
           "categories": {"id": "cat-food", "name": "Food", "type": "expense"}}
    calls = configure(client, monkeypatch, user("user-a", "a@example.com", "token-a"), [MockResponse(data=[row])])
    assert client.patch("/api/secure/budgets/budget-a", json=body).status_code == 200
    assert calls[0].kwargs["json"] == sent
