import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAuthenticatedIdentity, type BackendIdentity } from '../services/api';
import { IdentityRequestError, isIdentityTimeout, type IdentityStatus } from '../services/identity';

/**
 * The API host (Render Free) sleeps when idle, and a cold start can outlast one
 * verification timeout. Timeouts, and only timeouts, are retried automatically
 * a few times before the user is shown the retryable failure.
 */
export const WAKE_RETRY_LIMIT = 3;
export const WAKE_RETRY_DELAY_MS = 1000;
/** After this long without an answer, tell the user the server is probably waking up. */
export const SLOW_NOTICE_MS = 4000;

type Result = {
  owner?: object; identity: BackendIdentity | null; status: IdentityStatus; error: string | null; waking?: boolean;
};

export function useBackendIdentity(token: string | undefined) {
  // Bind results to this token lifetime without copying a token into state.
  const owner = useMemo(() => ({ present: Boolean(token) }), [token]);
  const [result, setResult] = useState<Result>({ identity: null, status: 'idle', error: null });
  const [attempt, setAttempt] = useState(0);
  const [slowOwner, setSlowOwner] = useState<object | null>(null);
  const inFlight = useRef<{ owner: object; controller: AbortController; promise: Promise<BackendIdentity> | null } | null>(null);
  // Automatic retries spent for one token lifetime, and the pending retry timer.
  const wake = useRef<{ owner: object | null; count: number; timer?: number }>({ owner: null, count: 0 });

  const verifyBackendIdentity = useCallback(() => {
    if (!token) return Promise.reject(new Error('Supabase session is required to contact the backend.'));
    if (inFlight.current?.owner === owner && inFlight.current.promise) return inFlight.current.promise;
    const controller = new AbortController();
    const request: NonNullable<typeof inFlight.current> = { owner, controller, promise: null };
    inFlight.current = request;
    setResult(previous => ({
      owner, identity: null, status: 'verifying', error: null, waking: previous.owner === owner && previous.waking,
    }));
    request.promise = fetchAuthenticatedIdentity(token, { signal: controller.signal })
      .then(identity => {
        if (inFlight.current === request && !controller.signal.aborted) {
          setResult({ owner, identity, status: 'verified', error: null });
        }
        return identity;
      })
      .catch(error => {
        if (inFlight.current !== request || controller.signal.aborted) throw error;
        if (wake.current.owner !== owner) wake.current = { owner, count: 0 };
        if (isIdentityTimeout(error) && wake.current.count < WAKE_RETRY_LIMIT) {
          // Probably a sleeping host: stay in "verifying" and try again shortly.
          wake.current.count += 1;
          setResult({ owner, identity: null, status: 'verifying', error: null, waking: true });
          window.clearTimeout(wake.current.timer);
          wake.current.timer = window.setTimeout(() => {
            wake.current.timer = undefined;
            setAttempt(value => value + 1);
          }, WAKE_RETRY_DELAY_MS);
        } else {
          setResult({
            owner, identity: null,
            status: error instanceof IdentityRequestError && error.kind === 'invalid-session' ? 'invalid-session' : 'unavailable',
            error: error instanceof Error ? error.message : 'Account verification is temporarily unavailable.',
          });
        }
        throw error;
      })
      .finally(() => { if (inFlight.current === request) inFlight.current = null; });
    return request.promise;
  }, [token, owner]);

  // A new token lifetime starts with a fresh retry budget and no slow notice.
  useEffect(() => {
    wake.current = { owner, count: 0 };
    setSlowOwner(null);
  }, [owner]);

  useEffect(() => {
    if (!token) return undefined;
    const slowTimer = window.setTimeout(() => setSlowOwner(owner), SLOW_NOTICE_MS);
    void verifyBackendIdentity()
      .catch(() => { /* State carries the retryable failure or a scheduled retry. */ })
      .finally(() => window.clearTimeout(slowTimer));
    return () => {
      window.clearTimeout(slowTimer);
      // Token change, unmount or the next attempt: no stale retry may fire.
      window.clearTimeout(wake.current.timer);
      wake.current.timer = undefined;
      const pending = inFlight.current;
      inFlight.current = null;
      pending?.controller.abort();
    };
  }, [token, attempt, owner, verifyBackendIdentity]);

  // Never expose a previous token's identity while the new effect is starting.
  const current = token && result.owner === owner ? result : null;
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
      // A manual retry gets a fresh automatic budget.
      wake.current = { owner, count: 0 };
      setAttempt(value => value + 1);
    }, [owner]),
  };
}
