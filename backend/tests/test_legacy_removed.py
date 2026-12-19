"""BUG-019: the legacy SQLite routes, PIN check and Telegram bot are removed.

They were contained (403) since T-010; removing them leaves only the
authenticated, row-level-secured Supabase path.
"""
import importlib.util

import pytest

from backend.api import app

LEGACY_ROUTES = [
    ("get", "/api/data"),
    ("post", "/api/transactions"),
    ("delete", "/api/transactions/1"),
    ("get", "/api/export"),
    ("get", "/api/backup"),
]


@pytest.mark.parametrize("method,path", LEGACY_ROUTES)
@pytest.mark.parametrize("headers", [{}, {"x-pin": "0000"}, {"x-pin": "2468"}])
def test_legacy_routes_no_longer_exist(client, method, path, headers):
    response = getattr(client, method)(path, headers=headers)
    assert response.status_code in (404, 405)


def test_no_legacy_route_is_registered():
    paths = {getattr(route, "path", "") for route in app.routes}
    assert not paths & {path for _, path in LEGACY_ROUTES} - {"/api/transactions/1"}
    assert "/api/transactions/{txn_id}" not in paths
    assert all(p.startswith(("/api/secure/", "/api/auth/")) or p in ("/healthz",) or not p.startswith("/api/")
               for p in paths)


@pytest.mark.parametrize("module", ["backend.db", "backend.bot", "backend.parser", "backend.export"])
def test_legacy_modules_are_gone(module):
    assert importlib.util.find_spec(module) is None


def test_secure_routes_still_require_a_bearer_token(client):
    for path in ("/api/secure/data", "/api/secure/export", "/api/secure/backup", "/api/secure/budgets"):
        assert client.get(path).status_code == 401
