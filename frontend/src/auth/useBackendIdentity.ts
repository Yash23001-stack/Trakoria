import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchAuthenticatedIdentity, type BackendIdentity } from '../services/api';
import { IdentityRequestError, type IdentityStatus } from '../services/identity';

export function useBackendIdentity(token: string | undefined) {
  // Bind results to this token lifetime without copying a token into state.
  const owner = useMemo(() => ({ present: Boolean(token) }), [token]);
  const [result, setResult] = useState<{
    owner?: object; identity: BackendIdentity | null; status: IdentityStatus; error: string | null;
  }>({ identity: null, status: 'idle', error: null });
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef<{ owner: object; controller: AbortController; promise: Promise<BackendIdentity> | null } | null>(null);

  const verifyBackendIdentity = useCallback(() => {
    if (!token) return Promise.reject(new Error('Supabase session is required to contact the backend.'));
    if (inFlight.current?.owner === owner && inFlight.current.promise) return inFlight.current.promise;
    const controller = new AbortController();
    const request: NonNullable<typeof inFlight.current> = { owner, controller, promise: null };
    inFlight.current = request;
    setResult({ owner, identity: null, status: 'verifying', error: null });
    request.promise = fetchAuthenticatedIdentity(token, { signal: controller.signal })
      .then(identity => {
        if (inFlight.current === request && !controller.signal.aborted) {
          setResult({ owner, identity, status: 'verified', error: null });
        }
        return identity;
      })
      .catch(error => {
        if (inFlight.current === request && !controller.signal.aborted) {
          setResult({ owner, identity: null,
            status: error instanceof IdentityRequestError && error.kind === 'invalid-session' ? 'invalid-session' : 'unavailable',
            error: error instanceof Error ? error.message : 'Account verification is temporarily unavailable.',
          });
        }
        throw error;
      })
      .finally(() => { if (inFlight.current === request) inFlight.current = null; });
    return request.promise;
  }, [token, owner]);

  useEffect(() => {
    if (token) void verifyBackendIdentity().catch(() => { /* State carries the retryable failure. */ });
    return () => {
      const pending = inFlight.current;
      inFlight.current = null;
      pending?.controller.abort();
    };
  }, [token, attempt, verifyBackendIdentity]);

  // Never expose a previous token's identity while the new effect is starting.
  const current = token && result.owner === owner ? result : null;
  return {
    backendIdentity: current?.identity ?? null,
    identityStatus: current?.status ?? (token ? 'verifying' : 'idle') as IdentityStatus,
    identityLoading: Boolean(token && (!current || current.status === 'verifying')),
    identityError: current?.error ?? null,
    identityVerified: current?.status === 'verified',
    verifyBackendIdentity,
    retryBackendIdentity: useCallback(() => {
      if (!inFlight.current) setAttempt(value => value + 1);
    }, []),
  };
}
