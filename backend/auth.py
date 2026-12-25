import logging
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from jwt.exceptions import (
    ExpiredSignatureError, InvalidTokenError, PyJWKClientConnectionError, PyJWKClientError, PyJWKSetError,
)

try:
    from .config import SupabaseSettings, get_supabase_settings
except ImportError:
    from config import SupabaseSettings, get_supabase_settings


logger = logging.getLogger(__name__)
bearer_scheme = HTTPBearer(auto_error=False)


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: str
    email: str | None
    claims: dict[str, Any]
    access_token: str


class AuthTokenError(Exception):
    """The token itself is not acceptable: expired, malformed or wrongly signed (401)."""


class AuthProviderUnavailable(Exception):
    """The token could not be checked: signing keys or configuration are unavailable (503).

    Access is still denied, but the user's session may be perfectly valid, so
    this must never be reported as an expired session.
    """


class SupabaseJWTVerifier:
    def __init__(self, settings: SupabaseSettings):
        if not settings.jwt_issuer or not settings.jwks_url:
            raise AuthProviderUnavailable("Supabase authentication is not configured.")

        self.audience = settings.jwt_audience
        self.issuer = settings.jwt_issuer
        self.jwk_client = PyJWKClient(settings.jwks_url)

    def _signing_key(self, token: str):
        """The key for this token, separating a bad token from a failed key fetch.

        A malformed token fails before any request, and an unknown key id stays a
        token error. Only transport failures and unusable key responses are the
        provider's.
        """
        try:
            return self.jwk_client.get_signing_key_from_jwt(token)
        except (PyJWKClientConnectionError, PyJWKSetError, OSError, ValueError) as exc:
            raise AuthProviderUnavailable("Signing keys are unavailable.") from exc

    def verify(self, token: str) -> AuthenticatedUser:
        try:
            signing_key = self._signing_key(token)
            claims = jwt.decode(
                token,
                signing_key.key,
                algorithms=["RS256", "ES256"],
                audience=self.audience,
                issuer=self.issuer,
                options={"require": ["aud", "exp", "iss", "sub"]},
            )
        except ExpiredSignatureError as exc:
            raise AuthTokenError("Token has expired.") from exc
        except (InvalidTokenError, PyJWKClientError) as exc:
            raise AuthTokenError("Token is invalid.") from exc

        user_id = claims.get("sub")
        if not isinstance(user_id, str) or not user_id.strip():
            raise AuthTokenError("Token is missing a subject.")

        email = claims.get("email")
        return AuthenticatedUser(
            user_id=user_id,
            email=email if isinstance(email, str) else None,
            claims=claims,
            access_token=token,
        )


@lru_cache(maxsize=8)
def _cached_jwt_verifier(url: str, audience: str) -> SupabaseJWTVerifier:
    # Cache public verification configuration only, never credentials or tokens.
    # PyJWKClient retains its bounded-lifetime JWKS cache and unknown-kid refresh.
    return SupabaseJWTVerifier(SupabaseSettings(
        url=url, jwt_audience=audience, anon_key=None,
        service_role_key=None, database_url=None,
    ))


def get_supabase_jwt_verifier() -> SupabaseJWTVerifier:
    settings = get_supabase_settings()
    return _cached_jwt_verifier(settings.normalized_url or "", settings.jwt_audience)


def _unauthorized(detail: str = "Invalid or missing authentication token.") -> HTTPException:
    return HTTPException(
        status_code=401,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def _verification_unavailable() -> HTTPException:
    return HTTPException(
        status_code=503,
        detail="Sign-in verification is temporarily unavailable. Please try again.",
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> AuthenticatedUser:
    if credentials is None:
        raise _unauthorized("Missing bearer authentication token.")

    if credentials.scheme.lower() != "bearer" or not credentials.credentials.strip():
        raise _unauthorized("Malformed bearer authentication token.")

    try:
        verifier = get_supabase_jwt_verifier()
        return verifier.verify(credentials.credentials)
    except AuthProviderUnavailable as exc:
        # The cause is logged by type only: never the token or an upstream message.
        logger.warning("Token verification unavailable cause=%s", type(exc.__cause__ or exc).__name__)
        raise _verification_unavailable() from exc
    except AuthTokenError as exc:
        raise _unauthorized(str(exc)) from exc
