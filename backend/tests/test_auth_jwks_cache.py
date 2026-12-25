"""Real PyJWT verification/cache paths with synthetic keys and mocked HTTP only."""
import http.client
import io
import json
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import Mock
from urllib.error import HTTPError, URLError

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from backend import auth
from backend.config import SupabaseSettings


@pytest.fixture(autouse=True)
def clear_verifiers():
    auth._cached_jwt_verifier.cache_clear()
    yield
    auth._cached_jwt_verifier.cache_clear()


def settings(url="https://synthetic.invalid", audience="authenticated"):
    return SupabaseSettings(url, None, None, None, audience)


def signing_key(kid="first", algorithm="RS256"):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048) if algorithm == "RS256" else ec.generate_private_key(ec.SECP256R1())
    encoder = jwt.algorithms.RSAAlgorithm if algorithm == "RS256" else jwt.algorithms.ECAlgorithm
    jwk = json.loads(encoder.to_jwk(key.public_key()))
    jwk.update(kid=kid, alg=algorithm, use="sig")
    return key, jwk


def token(key, kid="first", algorithm="RS256", **overrides):
    claims = {"sub": "synthetic-user", "aud": "authenticated", "iss": "https://synthetic.invalid/auth/v1",
              "exp": datetime.now(timezone.utc) + timedelta(minutes=5)}
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm=algorithm, headers={"kid": kid})


def mock_jwks(monkeypatch, *responses):
    def response(value):
        return value if isinstance(value, Exception) else io.BytesIO(json.dumps({"keys": value}).encode())
    opened = Mock(side_effect=[response(value) for value in responses])
    monkeypatch.setattr("urllib.request.build_opener", lambda *args: SimpleNamespace(open=opened))
    monkeypatch.setattr(auth, "get_supabase_settings", settings)
    return opened


def test_reuses_verifier_and_jwks_for_consecutive_protected_requests(monkeypatch):
    key, jwk = signing_key()
    opened = mock_jwks(monkeypatch, [jwk])
    credentials = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token(key))
    assert auth.get_current_user(credentials).user_id == "synthetic-user"
    assert auth.get_current_user(credentials).user_id == "synthetic-user"
    assert auth.get_supabase_jwt_verifier() is auth.get_supabase_jwt_verifier()
    assert opened.call_count == 1


def test_cache_is_bounded_and_keyed_by_normalized_url_and_audience(monkeypatch):
    monkeypatch.setattr(auth, "get_supabase_settings", settings)
    first = auth.get_supabase_jwt_verifier()
    monkeypatch.setattr(auth, "get_supabase_settings", lambda: settings("https://synthetic.invalid/"))
    assert auth.get_supabase_jwt_verifier() is first
    monkeypatch.setattr(auth, "get_supabase_settings", lambda: settings(audience="other"))
    assert auth.get_supabase_jwt_verifier() is not first
    for index in range(12):
        monkeypatch.setattr(auth, "get_supabase_settings", lambda i=index: settings(f"https://synthetic-{i}.invalid"))
        assert auth.get_supabase_jwt_verifier() is not first
    assert auth._cached_jwt_verifier.cache_info().currsize == 8


def test_unknown_kid_refreshes_keys_and_reuses_the_rotated_set(monkeypatch):
    old, old_jwk = signing_key()
    new, new_jwk = signing_key("rotated")
    opened = mock_jwks(monkeypatch, [old_jwk], [new_jwk])
    verifier = auth.get_supabase_jwt_verifier()
    verifier.verify(token(old))
    # Newer PyJWT versions throttle unknown-kid fetches after any successful fetch.
    # Exercise rotation after that existing safety cooldown, without sleeping.
    last_fetch = getattr(verifier.jwk_client, "_last_successful_fetch", None)
    if last_fetch is not None:
        monkeypatch.setattr(verifier.jwk_client, "_last_successful_fetch", last_fetch - 31)
    verifier.verify(token(new, kid="rotated"))
    verifier.verify(token(new, kid="rotated"))
    assert opened.call_count == 2


def test_jwks_expiry_refetches_using_the_same_verifier(monkeypatch):
    key, jwk = signing_key()
    opened = mock_jwks(monkeypatch, [jwk], [jwk])
    verifier = auth.get_supabase_jwt_verifier()
    verifier.verify(token(key))
    monkeypatch.setattr(verifier.jwk_client.jwk_set_cache, "is_expired", lambda: True)
    verifier.verify(token(key))
    assert opened.call_count == 2


def test_failed_rotation_lookup_fails_closed(monkeypatch):
    old, old_jwk = signing_key()
    new, _ = signing_key("rotated")
    opened = mock_jwks(monkeypatch, [old_jwk], URLError("synthetic unavailable"))
    verifier = auth.get_supabase_jwt_verifier()
    verifier.verify(token(old))
    last_fetch = getattr(verifier.jwk_client, "_last_successful_fetch", None)
    if last_fetch is not None:
        monkeypatch.setattr(verifier.jwk_client, "_last_successful_fetch", last_fetch - 31)
    # Still denied, but as a provider failure: the token was never judged.
    with pytest.raises(auth.AuthProviderUnavailable):
        verifier.verify(token(new, kid="rotated"))
    assert opened.call_count == 2


@pytest.mark.parametrize("overrides", [
    {"iss": "https://wrong.invalid/auth/v1"}, {"aud": "anon"},
    {"exp": datetime.now(timezone.utc) - timedelta(minutes=1)}, {"sub": ""},
])
def test_cached_verifier_still_rejects_invalid_claims(monkeypatch, overrides):
    key, jwk = signing_key()
    opened = mock_jwks(monkeypatch, [jwk])
    auth.get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token(key)))
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(HTTPAuthorizationCredentials(scheme="Bearer", credentials=token(key, **overrides)))
    assert caught.value.status_code == 401
    assert opened.call_count == 1


def test_cached_verifier_rejects_invalid_signature(monkeypatch):
    _, jwk = signing_key()
    wrong, _ = signing_key()
    mock_jwks(monkeypatch, [jwk])
    with pytest.raises(auth.AuthTokenError):
        auth.get_supabase_jwt_verifier().verify(token(wrong))


def test_cached_verifier_accepts_es256_without_broadening_algorithms(monkeypatch):
    key, jwk = signing_key(algorithm="ES256")
    mock_jwks(monkeypatch, [jwk])
    verifier = auth.get_supabase_jwt_verifier()
    verifier.verify(token(key, algorithm="ES256"))
    with pytest.raises(auth.AuthTokenError):
        verifier.verify(token("synthetic-hmac-key-with-at-least-32-characters", algorithm="HS256"))


# T-013 Phase 1: a provider failure must never look like an expired session.
def credentials_for(value):
    return HTTPAuthorizationCredentials(scheme="Bearer", credentials=value)


@pytest.mark.parametrize("failure", [
    URLError("synthetic unavailable"),
    TimeoutError("synthetic timeout"),
    ConnectionResetError("synthetic reset"),
    http.client.RemoteDisconnected("synthetic disconnect"),
    HTTPError("https://synthetic.invalid", 429, "Too Many Requests", {}, io.BytesIO()),
    HTTPError("https://synthetic.invalid", 503, "Unavailable", {}, io.BytesIO()),
    [],  # reachable, but no usable signing key
])
def test_valid_session_gets_503_not_401_while_keys_are_unavailable_then_recovers(monkeypatch, failure, caplog):
    key, jwk = signing_key()
    mock_jwks(monkeypatch, failure, [jwk])
    value = token(key)
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(credentials_for(value))
    assert caught.value.status_code == 503
    assert "WWW-Authenticate" not in (caught.value.headers or {})
    assert "synthetic" not in caught.value.detail
    assert value not in caplog.text and "synthetic" not in caplog.text
    # The same session works as soon as the provider does.
    assert auth.get_current_user(credentials_for(value)).user_id == "synthetic-user"


def test_non_json_key_response_is_a_provider_failure(monkeypatch):
    key, _ = signing_key()
    opened = Mock(return_value=io.BytesIO(b"<html>Bad gateway</html>"))
    monkeypatch.setattr("urllib.request.build_opener", lambda *args: SimpleNamespace(open=opened))
    monkeypatch.setattr(auth, "get_supabase_settings", settings)
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(credentials_for(token(key)))
    assert caught.value.status_code == 503


def test_missing_auth_configuration_is_not_reported_as_an_expired_session(monkeypatch):
    monkeypatch.setattr(auth, "get_supabase_settings", lambda: settings(url=None))
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(credentials_for("synthetic"))
    assert caught.value.status_code == 503


def test_malformed_token_is_rejected_without_contacting_the_provider(monkeypatch):
    opened = mock_jwks(monkeypatch, URLError("must not be called"))
    with pytest.raises(HTTPException) as caught:
        auth.get_current_user(credentials_for("not-a-jwt"))
    assert caught.value.status_code == 401
    assert opened.call_count == 0


def test_expired_token_and_unknown_key_are_still_401_when_the_provider_is_healthy(monkeypatch):
    key, jwk = signing_key()
    other, _ = signing_key("unknown")
    mock_jwks(monkeypatch, [jwk], [jwk])
    expired = token(key, exp=datetime.now(timezone.utc) - timedelta(minutes=1))
    for value, detail in ((expired, "Token has expired."), (token(other, kid="unknown"), "Token is invalid.")):
        with pytest.raises(HTTPException) as caught:
            auth.get_current_user(credentials_for(value))
        assert (caught.value.status_code, caught.value.detail) == (401, detail)
