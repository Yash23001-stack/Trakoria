"""T-014: browsers and proxies must not keep copies of API answers."""
import pytest

from backend.api import app
from backend.auth import AuthenticatedUser, get_current_user


@pytest.fixture
def signed_in(monkeypatch):
    monkeypatch.setattr("backend.postgres.financial.get_financial_client", lambda user: None)
    monkeypatch.setattr("backend.postgres.financial.dashboard_data", lambda *args: {"txns": []})
    monkeypatch.setattr("backend.postgres.financial.export_csv", lambda *args: "Date,Amount\n")
    monkeypatch.setattr("backend.postgres.financial.backup_json", lambda *args: {"transactions": []})
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser("user-a", None, {"sub": "user-a"}, "token-a")
    yield
    app.dependency_overrides.clear()


@pytest.mark.parametrize("path", ["/api/auth/me", "/api/secure/data", "/api/secure/export", "/api/secure/backup"])
def test_personal_answers_are_not_stored(client, signed_in, path):
    response = client.get(path)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"


def test_refusals_are_not_stored(client):
    response = client.get("/api/secure/data")
    assert response.status_code == 401
    assert response.headers["Cache-Control"] == "no-store"
