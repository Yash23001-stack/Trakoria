"""Option A: connection reuse and parallel reads for Supabase REST calls.

Uses a real HTTP/1.1 server on 127.0.0.1 (no external network) so keep-alive,
cookie and redirect behaviour are exercised through the real requests stack.
All data is synthetic.
"""
from __future__ import annotations

import contextvars
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi import HTTPException

from backend.auth import AuthenticatedUser
from backend.postgres import financial


def user(name: str) -> AuthenticatedUser:
    return AuthenticatedUser(user_id=name, email=f"{name}@example.test", claims={"sub": name}, access_token=f"token-{name}")


class LocalPostgrest:
    """Keep-alive server that records connections and request headers."""

    def __init__(self, *, redirect: bool = False):
        self.connections = 0
        self.requests: list[dict] = []
        self.lock = threading.Lock()
        outer = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def setup(self):
                super().setup()
                with outer.lock:
                    outer.connections += 1

            def do_GET(self):
                with outer.lock:
                    outer.requests.append({"path": self.path, "authorization": self.headers.get("Authorization"),
                                           "cookie": self.headers.get("Cookie")})
                if redirect:
                    self.send_response(302)
                    self.send_header("Location", "http://127.0.0.1:9/elsewhere")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                body = json.dumps([]).encode()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Range", "*/0")
                self.send_header("Set-Cookie", "__cf_bm=shared-edge-cookie; Path=/")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def log_message(self, *args):
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


@pytest.fixture()
def local_postgrest(monkeypatch):
    servers: list[LocalPostgrest] = []

    def start(**kwargs) -> LocalPostgrest:
        server = LocalPostgrest(**kwargs)
        servers.append(server)
        monkeypatch.setenv("SUPABASE_URL", server.url)
        monkeypatch.setenv("SUPABASE_ANON_KEY", "local-anon-key")
        # A fresh pool per test, so connection counts start from zero.
        monkeypatch.setattr(financial, "_SESSION", financial._new_session())
        return server

    yield start
    for server in servers:
        server.close()


def test_sequential_calls_reuse_one_connection(local_postgrest):
    server = local_postgrest()
    client = financial.get_financial_client(user("a"))
    for _ in range(5):
        financial.list_transactions(client)
    assert len(server.requests) == 5
    assert server.connections == 1


def test_credentials_are_per_request_and_cookies_are_never_shared(local_postgrest):
    server = local_postgrest()
    financial.list_transactions(financial.get_financial_client(user("a")))
    financial.list_transactions(financial.get_financial_client(user("b")))
    financial.list_budgets(financial.get_financial_client(user("a")))
    assert [r["authorization"] for r in server.requests] == ["Bearer token-a", "Bearer token-b", "Bearer token-a"]
    # The server set a cookie on every response; the session must never send it back.
    assert all(r["cookie"] is None for r in server.requests)
    assert len(financial._SESSION.cookies) == 0


def test_redirects_are_not_followed_and_fail_as_storage_errors(local_postgrest, caplog):
    server = local_postgrest(redirect=True)
    with pytest.raises(HTTPException) as caught:
        financial.list_transactions(financial.get_financial_client(user("a")))
    assert caught.value.status_code == 502
    assert len(server.requests) == 1  # the Location target was never requested
    assert "status=302" in caplog.text


def test_dashboard_reads_run_concurrently(monkeypatch):
    # Both reads must be in flight at once: a 2-party barrier only opens then.
    barrier = threading.Barrier(2, timeout=5)

    def fake_list(name):
        def read(client, *args, **kwargs):
            barrier.wait()
            return []
        return read

    monkeypatch.setattr(financial, "list_transactions", fake_list("transactions"))
    monkeypatch.setattr(financial, "list_budgets", fake_list("budgets"))
    from backend.accounting.dates import parse_context
    data = financial.dashboard_data(object(), parse_context("2026-12", "2026-12-19"))
    assert data["transactions"] == []


def test_a_failed_read_is_raised_after_both_finish():
    finished = []

    def failing():
        finished.append("transactions")
        raise HTTPException(status_code=502, detail=financial.STORAGE_ERROR_DETAIL)

    def slow_ok():
        threading.Event().wait(0.05)
        finished.append("budgets")
        return ["ok"]

    with pytest.raises(HTTPException) as caught:
        financial._in_parallel(failing, slow_ok)
    assert caught.value.status_code == 502
    assert sorted(finished) == ["budgets", "transactions"]


def test_results_keep_argument_order_and_caller_context():
    marker = contextvars.ContextVar("marker", default="unset")
    marker.set("request-123")
    assert financial._in_parallel(lambda: ("first", marker.get()), lambda: ("second", marker.get())) == [
        ("first", "request-123"), ("second", "request-123")]
