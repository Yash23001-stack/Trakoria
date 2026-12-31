import pytest

from backend.config import get_cors_origins


def test_cors_origins_default_to_local_development(monkeypatch):
    monkeypatch.delenv("CORS_ORIGINS", raising=False)

    assert get_cors_origins() == [
        "http://localhost:5175",
        "http://127.0.0.1:5175",
    ]


def test_cors_origins_are_explicit_and_trimmed(monkeypatch):
    monkeypatch.setenv(
        "CORS_ORIGINS",
        " https://trakoria.pages.dev/ , https://trakoria-staging.pages.dev ",
    )

    assert get_cors_origins() == [
        "https://trakoria.pages.dev",
        "https://trakoria-staging.pages.dev",
    ]


def test_cors_origins_reject_wildcards(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "*")

    with pytest.raises(ValueError, match="wildcard"):
        get_cors_origins()


def test_health_endpoint_is_available(client):
    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


# BUG-025: API docs are off unless explicitly enabled; /healthz reports the deployed revision.
def test_api_docs_are_disabled_by_default(client):
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


@pytest.mark.parametrize("value,expected", [
    (None, None), ("", None), ("0", None), ("false", None), ("1", "/openapi.json"), ("true", "/openapi.json"), (" YES ", "/openapi.json"),
])
def test_api_docs_switch(value, expected):
    from backend.api import api_docs_urls
    environ = {} if value is None else {"TRAKORIA_EXPOSE_API_DOCS": value}
    urls = api_docs_urls(environ)
    assert urls["openapi_url"] == expected
    assert (urls["docs_url"] is None) == (expected is None)


@pytest.mark.parametrize("commit,expected", [
    ("2790ae8d1f0c4b5e6a7b8c9d0e1f2a3b4c5d6e7f", "2790ae8"), ("2790AE8", "2790ae8"),
    (None, None), ("", None), ("main", None), ("12345", None), ("zz90ae8", None), ("a" * 41, None),
])
def test_deployed_revision(commit, expected):
    from backend.api import deployed_revision
    for name in ("RENDER_GIT_COMMIT", "VERCEL_GIT_COMMIT_SHA"):
        assert deployed_revision({} if commit is None else {name: commit}) == expected


def test_health_reports_revision_when_deployed(client, monkeypatch):
    monkeypatch.setenv("RENDER_GIT_COMMIT", "2790ae8d1f0c4b5e6a7b8c9d0e1f2a3b4c5d6e7f")
    assert client.get("/healthz").json() == {"status": "ok", "revision": "2790ae8"}
