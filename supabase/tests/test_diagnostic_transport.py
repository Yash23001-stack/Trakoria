"""Actual installed library paths, synthetic inputs, mocks only; never the app."""

import asyncio
import http.client
import io
import logging
import socket
from unittest.mock import Mock, patch
from urllib import request
from urllib.error import URLError

import jwt
import pytest
import requests

from backend.tests import local_supabase_safety as safety


LOCAL = "http://127.0.0.1:56000"
JWKS = LOCAL + "/auth/v1/.well-known/jwks.json"


@pytest.fixture(autouse=True)
def forbid_real_io_and_inherited_proxies(monkeypatch):
    attempted = Mock(side_effect=AssertionError("TEST_REAL_IO_FORBIDDEN"))
    for name in ("create_connection", "getaddrinfo"):
        monkeypatch.setattr(socket, name, attempted)
    for name in ("connect", "connect_ex", "send", "sendall", "sendto"):
        monkeypatch.setattr(socket.socket, name, attempted)
    monkeypatch.setattr(request, "getproxies", lambda: {})
    monkeypatch.setattr(request, "_opener", None)
    yield attempted
    attempted.assert_not_called()


def urllib_reply(req, **kwargs):
    return io.BytesIO(b'{"keys": []}')


def requests_reply(prepared, **kwargs):
    response = requests.Response()
    response.status_code = 200
    response._content = b'{"synthetic": true}'
    response._content_consumed = True
    response.request = prepared
    response.url = prepared.url
    return response


def test_actual_pyjwt_2151_opener_path_uses_only_injected_mock():
    assert jwt.__version__ == "2.15.1", "Review JWKS transport when installed PyJWT changes."
    transport = Mock(side_effect=urllib_reply)
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        # PyJWT must exercise its own build_opener().open(), not the old patch.
        with patch.object(request, "urlopen", side_effect=AssertionError("Wrong path")) as old_symbol:
            assert jwt.PyJWKClient(JWKS, cache_jwk_set=False).fetch_data() == {"keys": []}
            old_symbol.assert_not_called()
    assert transport.call_count == 1
    assert transport.call_args.args[0].full_url == JWKS


def test_actual_pyjwt_proxy_enabled_opener_fails_before_mock(monkeypatch):
    monkeypatch.setattr(request, "getproxies", lambda: {"http": "http://synthetic-proxy.invalid:9"})
    transport = Mock(side_effect=urllib_reply)
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError, match="LOCAL_PROXY_REJECTED"):
            jwt.PyJWKClient(JWKS, cache_jwk_set=False).fetch_data()
    transport.assert_not_called()


@pytest.mark.parametrize("url", [
    "https://synthetic.supabase.co:443/keys", "http://localhost:56000/keys",
    "http://127.0.0.2:56000/keys", "http://192.168.1.2:56000/keys",
    "http://127.0.0.1:56001/keys", "https://127.0.0.1:56000/keys",
    "http://127.0.0.1/keys", "http://[::1]:56000/keys",
    "http://synthetic:secret@127.0.0.1:56000/keys",
])
def test_actual_pyjwt_unapproved_destination_fails_before_mock(url):
    transport = Mock()
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError, match="LOCAL_TARGET_REJECTED"):
            jwt.PyJWKClient(url, cache_jwk_set=False).fetch_data()
    transport.assert_not_called()


def test_real_transport_is_disabled_even_for_approved_pyjwt():
    with safety.diagnostic_transport_guard(LOCAL):
        with pytest.raises(safety.DiagnosticTransportDisabled, match="DIAGNOSTIC_IO_DISABLED"):
            jwt.PyJWKClient(JWKS, cache_jwk_set=False).fetch_data()


@pytest.mark.parametrize("origin", ["http://127.0.0.1:56123", "https://[::1]:56000"])
def test_explicitly_approved_origin_reaches_mock_only(origin):
    transport = Mock(side_effect=urllib_reply)
    with safety.diagnostic_transport_guard(origin, urllib_transport=transport):
        assert jwt.PyJWKClient(origin + "/keys", cache_jwk_set=False).fetch_data() == {"keys": []}
    assert transport.call_count == 1
    assert transport.call_args.args[0].full_url == origin + "/keys"


def test_helper_is_disabled_without_diagnostic_context():
    with pytest.raises(safety.DiagnosticTransportDisabled):
        safety.open_local_request(JWKS, origin=LOCAL)


@pytest.mark.parametrize("proxy", ["http://synthetic.invalid:9", "http://user:synthetic-secret@127.0.0.1:56000"])
def test_prebuilt_proxy_opener_is_rejected(proxy):
    opener = request.build_opener(request.ProxyHandler({"http": proxy}))
    transport = Mock()
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError, match="LOCAL_PROXY_REJECTED"):
            opener.open(JWKS)
    transport.assert_not_called()


def test_cached_proxy_opener_cannot_bypass_urlopen(monkeypatch):
    opener = request.build_opener(request.ProxyHandler({"http": "http://synthetic.invalid:9"}))
    monkeypatch.setattr(request, "_opener", opener)
    transport = Mock()
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError):
            request.urlopen(JWKS)
    transport.assert_not_called()


def test_custom_opener_handler_is_not_dispatched():
    class UntrustedHandler(request.HTTPHandler):
        def http_open(self, req):
            raise AssertionError("Custom handler must never run")

    opener = request.build_opener(request.ProxyHandler({}), UntrustedHandler())
    transport = Mock(side_effect=urllib_reply)
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with opener.open(JWKS) as response:
            assert response.read() == b'{"keys": []}'
    assert transport.call_count == 1


@pytest.mark.parametrize("mutation", ["proxy", "host", "tunnel", "header", "proxy_header"])
def test_effective_request_target_and_proxy_headers_cannot_be_spoofed(mutation):
    req = request.Request(JWKS)
    if mutation == "proxy":
        req.set_proxy("synthetic.invalid:9", "http")
    elif mutation == "host":
        req.host = "127.0.0.1:56001"
    elif mutation == "tunnel":
        req._tunnel_host = "synthetic.invalid:443"
    elif mutation == "header":
        req.add_header("Host", "synthetic.invalid:9")
    else:
        req.add_header("Proxy-Authorization", "synthetic-secret")
    transport = Mock()
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError):
            request.build_opener(request.ProxyHandler({})).open(req)
    transport.assert_not_called()


@pytest.mark.parametrize("location", ["https://synthetic.invalid/keys", "http://127.0.0.1:56001/keys", JWKS])
def test_urllib_redirects_are_rejected_without_following(location):
    response = io.BytesIO(b"")
    response.status = 302
    response.headers = {"Location": location}
    transport = Mock(return_value=response)
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError, match="LOCAL_REDIRECT_REJECTED"):
            request.urlopen(JWKS)
    assert transport.call_count == 1
    assert response.closed


def test_requests_approved_local_path_uses_only_mock():
    transport = Mock(side_effect=requests_reply)
    with safety.diagnostic_transport_guard(LOCAL, requests_transport=transport):
        response = requests.get(LOCAL + "/synthetic", allow_redirects=True)
        assert response.json() == {"synthetic": True}
    assert transport.call_count == 1
    assert transport.call_args.args[0].url == LOCAL + "/synthetic"


@pytest.mark.parametrize("route", ["request", "session_proxy", "send", "adapter"])
def test_explicit_requests_proxies_fail_before_mock(route):
    transport = Mock()
    proxy = {"http": "http://synthetic.invalid:9"}
    with safety.diagnostic_transport_guard(LOCAL, requests_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError, match="LOCAL_PROXY_REJECTED"):
            if route == "request":
                requests.get(LOCAL, proxies=proxy)
            elif route == "session_proxy":
                with requests.Session() as session:
                    session.proxies = proxy
                    session.get(LOCAL)
            else:
                prepared = requests.Request("GET", LOCAL).prepare()
                sender = requests.Session() if route == "send" else requests.adapters.HTTPAdapter()
                sender.send(prepared, proxies=proxy)
    transport.assert_not_called()


@pytest.mark.parametrize("route", ["send", "adapter"])
def test_requests_direct_dispatch_still_checks_destination(route):
    transport = Mock()
    with safety.diagnostic_transport_guard(LOCAL, requests_transport=transport):
        prepared = requests.Request("GET", "https://synthetic.invalid:443").prepare()
        sender = requests.Session() if route == "send" else requests.adapters.HTTPAdapter()
        with pytest.raises(safety.LocalTestConfigurationError):
            sender.send(prepared)
    transport.assert_not_called()


def test_requests_redirect_response_is_rejected():
    def redirect(prepared, **kwargs):
        response = requests_reply(prepared)
        response.status_code = 307
        response.headers["Location"] = "http://127.0.0.1:56001/elsewhere"
        return response

    transport = Mock(side_effect=redirect)
    with safety.diagnostic_transport_guard(LOCAL, requests_transport=transport):
        with pytest.raises(safety.LocalTestConfigurationError, match="LOCAL_REDIRECT_REJECTED"):
            requests.get(LOCAL)
    assert transport.call_count == 1


@pytest.mark.parametrize("call", [
    lambda: socket.create_connection(("127.0.0.1", 56000)),
    lambda: socket.getaddrinfo("synthetic.invalid", 443),
    lambda: socket.socket.connect(None, ("127.0.0.1", 56000)),
    lambda: socket.socket.connect_ex(None, ("127.0.0.1", 56000)),
    lambda: socket.socket.sendall(None, b"synthetic"),
    lambda: socket.socket.sendto(None, b"synthetic", ("127.0.0.1", 56000)),
    lambda: http.client.HTTPConnection("127.0.0.1", 56000).connect(),
    lambda: http.client.HTTPSConnection("127.0.0.1", 56000).connect(),
])
def test_raw_transport_fallbacks_are_disabled(call):
    with safety.diagnostic_transport_guard(LOCAL):
        with pytest.raises(safety.DiagnosticTransportDisabled):
            call()


@pytest.mark.parametrize("error", [RuntimeError("synthetic-secret"), TimeoutError("synthetic-secret"), asyncio.CancelledError("synthetic-secret")])
def test_errors_and_cancellation_preserve_identity_without_telemetry(error, caplog, capsys):
    caplog.set_level(logging.DEBUG)
    transport = Mock(side_effect=error)
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
        with pytest.raises(type(error)) as caught:
            request.urlopen(JWKS)
        assert caught.value is error
    assert caplog.text == ""
    captured = capsys.readouterr()
    assert captured.out == captured.err == ""


def test_pyjwt_keeps_error_wrapping_and_cancellation_semantics_without_telemetry(caplog, capsys):
    caplog.set_level(logging.DEBUG)
    error = URLError("synthetic-secret-url-and-credentials")
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=Mock(side_effect=error)):
        with pytest.raises(jwt.PyJWKClientConnectionError) as caught:
            jwt.PyJWKClient(JWKS).fetch_data()
        assert caught.value.__cause__ is error
    cancellation = asyncio.CancelledError("synthetic-secret")
    with safety.diagnostic_transport_guard(LOCAL, urllib_transport=Mock(side_effect=cancellation)):
        with pytest.raises(asyncio.CancelledError) as caught:
            jwt.PyJWKClient(JWKS).fetch_data()
        assert caught.value is cancellation
    assert caplog.text == ""
    captured = capsys.readouterr()
    assert captured.out == captured.err == ""


@pytest.mark.parametrize("error", [requests.ConnectionError("synthetic-secret"), requests.Timeout("synthetic-secret"), asyncio.CancelledError("synthetic-secret")])
def test_requests_errors_and_cancellation_are_not_swallowed(error, caplog, capsys):
    caplog.set_level(logging.DEBUG)
    session = requests.Session()
    with safety.diagnostic_transport_guard(LOCAL, requests_transport=Mock(side_effect=error)):
        with pytest.raises(type(error)) as caught:
            session.get(LOCAL)
        assert caught.value is error
        assert session.trust_env is True
    assert caplog.text == ""
    captured = capsys.readouterr()
    assert captured.out == captured.err == ""


def test_cancellation_unwinds_and_restores_transport_scope():
    original = request.OpenerDirector.open
    cancellation = asyncio.CancelledError("synthetic-secret")
    with pytest.raises(asyncio.CancelledError) as caught:
        with safety.diagnostic_transport_guard(LOCAL, urllib_transport=Mock(side_effect=cancellation)):
            request.urlopen(JWKS)
    assert caught.value is cancellation
    assert request.OpenerDirector.open is original
    with pytest.raises(safety.DiagnosticTransportDisabled):
        safety.open_local_request(JWKS)


def test_rejected_secret_url_is_sanitized_and_scope_is_restored(caplog, capsys):
    original = request.OpenerDirector.open
    with safety.diagnostic_transport_guard(LOCAL):
        with pytest.raises(safety.LocalTestConfigurationError) as caught:
            request.urlopen("https://synthetic-user:synthetic-secret@synthetic.invalid:443/")
        assert "synthetic" not in str(caught.value)
        with pytest.raises(safety.LocalTestConfigurationError, match="DIAGNOSTIC_SCOPE_REJECTED"):
            with safety.diagnostic_transport_guard(LOCAL):
                pass
    assert request.OpenerDirector.open is original
    assert caplog.text == ""
    captured = capsys.readouterr()
    assert captured.out == captured.err == ""
