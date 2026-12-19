"""Mock-only diagnostic boundary; standard library only, no environment reads.

Only literal loopback IPs with explicit ports are accepted. Rejecting hostnames
avoids DNS/hosts-file ambiguity. Real I/O is disabled even for loopback: there is
no safe-real-transport mode. This is not production code or an OS sandbox.
"""

from dataclasses import dataclass, field
from contextlib import contextmanager, ExitStack
from contextvars import ContextVar
import http.client
from ipaddress import ip_address
import socket
from unittest.mock import patch
from urllib import request
from urllib.parse import urlsplit


class LocalTestConfigurationError(ValueError):
    pass


class LocalTestsDisabled(LocalTestConfigurationError):
    pass


class DiagnosticTransportDisabled(RuntimeError):
    """Real I/O is never an option in the diagnostic harness."""


_diagnostic_origin = ContextVar("trakoria_diagnostic_origin", default=None)


def require_local_url(url, *, base=False, origin=None):
    """Validate without DNS, sockets or echoing a rejected URL/credentials."""
    try:
        if not isinstance(url, str) or any(ord(char) <= 32 for char in url):
            raise ValueError
        parsed = urlsplit(url)
        if (parsed.scheme not in {"http", "https"} or not parsed.hostname
                or not ip_address(parsed.hostname).is_loopback
                or parsed.username is not None or parsed.password is not None
                or parsed.port is None or not 1 <= parsed.port <= 65535
                or "\\" in url or "%" in parsed.netloc or parsed.fragment):
            raise ValueError
        if base and (parsed.path not in {"", "/"} or parsed.query):
            raise ValueError
        if origin:
            trusted = urlsplit(require_local_url(origin, base=True))
            if (parsed.scheme, parsed.hostname, parsed.port) != (
                trusted.scheme, trusted.hostname, trusted.port
            ):
                raise ValueError
    except (ValueError, TypeError):
        raise LocalTestConfigurationError(
            "LOCAL_TARGET_REJECTED: hosted targets are forbidden; require an HTTP(S) "
            "literal loopback IP and explicit approved port without URL credentials."
        ) from None
    return url.rstrip("/") if base else url


@dataclass(frozen=True)
class SupabaseLocalSettings:
    url: str
    anon_key: str = field(repr=False)
    service_role_key: str = field(repr=False)

    def __post_init__(self):
        require_local_url(self.url, base=True)


def local_test_settings(environ):
    # Reject unsafe destinations even if opt-in or keys are missing. Generic
    # credentials are never selected or mixed with the dedicated local values.
    for name in ("SUPABASE_URL", "LOCAL_SUPABASE_URL"):
        if environ.get(name):
            require_local_url(environ[name], base=True)
    if environ.get("TRAKORIA_RUN_LOCAL_SUPABASE_TESTS") != "1":
        raise LocalTestsDisabled("Local Supabase mutation tests require explicit opt-in.")
    names = ("LOCAL_SUPABASE_URL", "LOCAL_SUPABASE_ANON_KEY", "LOCAL_SUPABASE_SERVICE_ROLE_KEY")
    if any(not environ.get(name, "").strip() for name in names):
        raise LocalTestConfigurationError("Opted-in tests require all three LOCAL_SUPABASE settings.")
    return SupabaseLocalSettings(
        require_local_url(environ[names[0]], base=True), environ[names[1]], environ[names[2]]
    )


class NoLocalRedirects(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise LocalTestConfigurationError("HTTP redirects are forbidden in local tests.")


def open_local_request(url, data=None, timeout=10, *, context=None, origin=None):
    destination = url.full_url if isinstance(url, request.Request) else url
    require_local_url(destination, origin=origin)
    approved = _diagnostic_origin.get()
    if approved is None:
        raise DiagnosticTransportDisabled("DIAGNOSTIC_IO_DISABLED: real transport is disabled.")
    require_local_url(destination, origin=approved)
    return request.urlopen(url, data=data, timeout=timeout, context=context)


def local_session_request(original, origin):
    """Wrap requests.Session.request without importing requests in offline tests."""
    require_local_url(origin, base=True)

    def guarded(session, method, url, **kwargs):
        require_local_url(url, origin=origin)
        if kwargs.get("proxies"):
            raise LocalTestConfigurationError("LOCAL_PROXY_REJECTED: explicit proxies are forbidden.")
        previous_trust = session.trust_env
        session.trust_env = False
        kwargs["proxies"] = {}
        kwargs["allow_redirects"] = False
        try:
            return original(session, method, url, **kwargs)
        finally:
            session.trust_env = previous_trust

    return guarded


def _deny_real_io(*args, **kwargs):
    # Never interpolate arguments or an exception: these can contain secrets.
    raise DiagnosticTransportDisabled("DIAGNOSTIC_IO_DISABLED: real transport is disabled.")


def _check_headers(headers, origin):
    expected = urlsplit(origin).netloc
    for name, value in headers.items():
        if name.lower() in {"proxy-authorization", "proxy-connection"}:
            raise LocalTestConfigurationError("LOCAL_PROXY_REJECTED: proxy headers are forbidden.")
        if name.lower() == "host" and value != expected:
            raise LocalTestConfigurationError("LOCAL_TARGET_REJECTED: Host differs from approved origin.")


def _reject_redirect(response):
    status = getattr(response, "status", None) or getattr(response, "status_code", None)
    if isinstance(status, int) and 300 <= status < 400:
        response.close()
        raise LocalTestConfigurationError("LOCAL_REDIRECT_REJECTED: redirects are forbidden.")
    return response


@contextmanager
def diagnostic_transport_guard(origin, *, urllib_transport=None, requests_transport=None):
    """Intercept supported Python HTTP paths; dispatch ONLY to trusted mocks.

    No real-transport escape hatch exists, even for loopback. Socket/HTTP
    fallbacks are disabled as defense in depth. This scoped patch is for serial
    trusted tests, not a sandbox for arbitrary native code or other processes.
    Exceptions/cancellations from injected mocks propagate; no telemetry is emitted.
    """
    origin = require_local_url(origin, base=True)
    if _diagnostic_origin.get() is not None:
        raise LocalTestConfigurationError("DIAGNOSTIC_SCOPE_REJECTED: nested guards are forbidden.")

    def guarded_open(opener, url, data=None, timeout=10):
        require_local_url(url.full_url if isinstance(url, request.Request) else url, origin=origin)
        req = url if isinstance(url, request.Request) else request.Request(url, data=data)
        require_local_url(req.full_url, origin=origin)
        parsed = urlsplit(req.full_url)
        if (req.has_proxy() or req.host != parsed.netloc or req.type != parsed.scheme
                or getattr(req, "_tunnel_host", None)):
            raise LocalTestConfigurationError("LOCAL_PROXY_REJECTED: effective request target differs.")
        _check_headers(dict(req.header_items()), origin)
        if opener is not None and any(
            isinstance(handler, request.ProxyHandler) and handler.proxies
            for handler in opener.handlers
        ):
            raise LocalTestConfigurationError("LOCAL_PROXY_REJECTED: proxy-enabled opener is forbidden.")
        if urllib_transport is None:
            _deny_real_io()
        return _reject_redirect(urllib_transport(req, data=data, timeout=timeout))

    def guarded_urlopen(url, data=None, timeout=10, *, context=None):
        return guarded_open(getattr(request, "_opener", None), url, data=data, timeout=timeout)

    def guarded_send(sender, prepared, **kwargs):
        require_local_url(prepared.url, origin=origin)
        _check_headers(prepared.headers, origin)
        if kwargs.get("proxies"):
            raise LocalTestConfigurationError("LOCAL_PROXY_REJECTED: proxies are forbidden.")
        if requests_transport is None:
            _deny_real_io()
        return _reject_redirect(requests_transport(prepared, **kwargs))

    with ExitStack() as stack:
        stack.enter_context(patch.object(request, "urlopen", guarded_urlopen))
        # Covers PyJWT 2.15.1, prebuilt openers and urlopen's cached default opener.
        stack.enter_context(patch.object(request.OpenerDirector, "open", guarded_open))
        for name in ("create_connection", "getaddrinfo"):
            stack.enter_context(patch.object(socket, name, _deny_real_io))
        for name in ("connect", "connect_ex", "send", "sendall", "sendto", "sendmsg"):
            if hasattr(socket.socket, name):
                stack.enter_context(patch.object(socket.socket, name, _deny_real_io))
        for cls, name in ((http.client.HTTPConnection, "connect"),
                          (http.client.HTTPSConnection, "connect"),
                          (http.client.HTTPConnection, "send")):
            stack.enter_context(patch.object(cls, name, _deny_real_io))
        try:
            import requests
        except ImportError:
            requests = None
        if requests is not None:
            stack.enter_context(patch.object(requests.sessions.Session, "request", local_session_request(
                requests.sessions.Session.request, origin
            )))
            stack.enter_context(patch.object(requests.sessions.Session, "send", guarded_send))
            stack.enter_context(patch.object(requests.adapters.HTTPAdapter, "send", guarded_send))
        token = _diagnostic_origin.set(origin)
        try:
            yield
        finally:
            _diagnostic_origin.reset(token)
