import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAuthenticatedIdentity, type BackendIdentity } from '../services/api';
import { isTemporaryFailure } from '../services/http';
import { IdentityRequestError, isTemporaryIdentityFailure, type IdentityStatus } from '../services/identity';
import { readWithRetry } from '../services/retry';

/** After this long without an answer, tell the user the server is probably waking up. */
export const SLOW_NOTICE_MS = 4000;

// The check only reads, so temporary failures of the host or provider are retried
// within the shared time limit. An invalid session is reported at once.
const canRetry = (error: unknown) => isTemporaryIdentityFailure(error) || isTemporaryFailure(error);

type Result = {
  owner?: object; identity: BackendIdentity | null; status: IdentityStatus; error: string | null; waking?: boolean;
};

/**
 * Verifies each access token with the API. Supabase replaces the token regularly;
 * when `userId` shows the new one belongs to the user the API last verified, that
 * identity stays in use while the new token is checked, so the dashboard is not
 * taken away. The API still checks the token on every request, and a rejected token
 * ends the identity at once. Signing out or changing user always starts from nothing.
 */
export function useBackendIdentity(token: string | undefined, userId?: string) {
  // Bind results to this token lifetime without copying a token into state.
  const owner = useMemo(() => ({ present: Boolean(token) }), [token]);
  const [result, setResult] = useState<Result>({ identity: null, status: 'idle', error: null });
  const [lastVerified, setLastVerified] = useState<BackendIdentity | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [slowOwner, setSlowOwner] = useState<object | null>(null);
  const inFlight = useRef<{ owner: object; controller: AbortController; promise: Promise<BackendIdentity> | null } | null>(null);

  const verifyBackendIdentity = useCallback(() => {
    if (!token) return Promise.reject(new Error('Supabase session is required to contact the backend.'));
    if (inFlight.current?.owner === owner && inFlight.current.promise) return inFlight.current.promise;
    const controller = new AbortController();
    const request: NonNullable<typeof inFlight.current> = { owner, controller, promise: null };
    inFlight.current = request;
    setResult(previous => ({
      owner, identity: null, status: 'verifying', error: null, waking: previous.owner === owner && previous.waking,
    }));
    request.promise = readWithRetry(() => fetchAuthenticatedIdentity(token, { signal: controller.signal }), {
      signal: controller.signal,
      isRetryable: canRetry,
      onRetry: () => {
        // Stay in "verifying" and say the server is waking up; nothing has failed yet.
        if (inFlight.current === request) setResult({ owner, identity: null, status: 'verifying', error: null, waking: true });
      },
    })
      .then(identity => {
        if (inFlight.current === request && !controller.signal.aborted) {
          setResult({ owner, identity, status: 'verified', error: null });
          setLastVerified(identity);
        }
        return identity;
      })
      .catch(error => {
        if (inFlight.current !== request || controller.signal.aborted) throw error;
        const rejected = error instanceof IdentityRequestError && error.kind === 'invalid-session';
        if (rejected) setLastVerified(null);
        setResult({
          owner, identity: null,
          status: rejected ? 'invalid-session' : 'unavailable',
          error: error instanceof Error ? error.message : 'Account verification is temporarily unavailable.',
        });
        throw error;
      })
      .finally(() => { if (inFlight.current === request) inFlight.current = null; });
    return request.promise;
  }, [token, owner]);

  // Never carry an identity past a sign-out or into another user's session.
  useEffect(() => {
    setLastVerified(previous => (token && previous?.user_id === userId ? previous : null));
  }, [token, userId]);

  // A new token lifetime starts with no slow notice.
  useEffect(() => { setSlowOwner(null); }, [owner]);

  useEffect(() => {
    if (!token) return undefined;
    const slowTimer = window.setTimeout(() => setSlowOwner(owner), SLOW_NOTICE_MS);
    void verifyBackendIdentity()
      .catch(() => { /* State carries the retryable failure. */ })
      .finally(() => window.clearTimeout(slowTimer));
    return () => {
      window.clearTimeout(slowTimer);
      // Token change, unmount or the next attempt: aborting also cancels pending retries.
      const pending = inFlight.current;
      inFlight.current = null;
      pending?.controller.abort();
    };
  }, [token, attempt, owner, verifyBackendIdentity]);

  // Never expose a previous token's result while the new effect is starting.
  const checked = token && result.owner === owner ? result : null;
  const renewing = Boolean(token) && checked?.status !== 'verified'
    && lastVerified !== null && lastVerified.user_id === userId;
  const current: Result | null = renewing ? { identity: lastVerified, status: 'verified', error: null } : checked;
  return {
    backendIdentity: current?.identity ?? null,
    identityStatus: current?.status ?? (token ? 'verifying' : 'idle') as IdentityStatus,
    identityLoading: Boolean(token && (!current || current.status === 'verifying')),
    identityError: current?.error ?? null,
    identityVerified: current?.status === 'verified',
    /** Verification is slow or being retried: the API host is probably waking up. */
    identityWaking: Boolean(token && current?.status === 'verifying' && (current.waking || slowOwner === owner)),
    verifyBackendIdentity,
    retryBackendIdentity: useCallback(() => {
      if (inFlight.current) return;
      setAttempt(value => value + 1);
    }, []),
  };
}
