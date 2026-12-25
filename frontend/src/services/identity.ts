import { REQUEST_TIMEOUT_MS, TEMPORARY_STATUSES, isLapsedToken } from './http';

export type BackendIdentity = { user_id: string; email: string | null };
export type IdentityRequestOptions = { signal?: AbortSignal; timeoutMs?: number };
export type IdentityStatus = 'idle' | 'verifying' | 'verified' | 'unavailable' | 'invalid-session';

export type IdentityFailureReason = 'timeout' | 'response' | 'network' | 'cancelled' | 'other';

export class IdentityRequestError extends Error {
  constructor(
    public readonly kind: 'unavailable' | 'invalid-session' | 'cancelled',
    message: string,
    public readonly reason: IdentityFailureReason = 'other',
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'IdentityRequestError';
  }
}

/**
 * True when the host or provider failed without judging the session, so asking
 * again is safe and may succeed. An invalid session is never retried.
 */
export function isTemporaryIdentityFailure(error: unknown): boolean {
  if (!(error instanceof IdentityRequestError) || error.kind !== 'unavailable') return false;
  return error.reason === 'timeout' || error.reason === 'network'
    || (error.status !== undefined && TEMPORARY_STATUSES.has(error.status));
}

// A local build setting; never changes the hosted service's timeout/configuration.
export function identityTimeoutMs(value = import.meta.env.VITE_AUTH_IDENTITY_TIMEOUT_MS): number {
  const timeout = Number(value);
  return Number.isFinite(timeout) && timeout >= 1000 && timeout <= 60000 ? timeout : REQUEST_TIMEOUT_MS;
}

export async function requestIdentity(
  url: string, token: string, options: IdentityRequestOptions = {},
): Promise<BackendIdentity> {
  const controller = new AbortController();
  let timedOut = false;
  const timeout = options.timeoutMs === undefined ? identityTimeoutMs() :
    Math.max(1, Math.min(60000, options.timeoutMs || identityTimeoutMs()));
  let rejectAbort!: (error: Error) => void;
  const aborted = new Promise<never>((_resolve, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(new IdentityRequestError(
    timedOut ? 'unavailable' : 'cancelled',
    timedOut ? 'Account verification timed out. Please retry.' : 'Account verification cancelled.',
    timedOut ? 'timeout' : 'cancelled',
  ));
  const cancel = () => controller.abort();
  controller.signal.addEventListener('abort', onAbort, { once: true });
  options.signal?.addEventListener('abort', cancel, { once: true });
  const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeout);

  try {
    if (options.signal?.aborted) controller.abort();
    const request = async () => {
      if (controller.signal.aborted) return aborted;
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) {
        // A lapsed token is waiting for Supabase to renew it; only other 401s reject the session.
        const rejected = response.status === 401 && !await isLapsedToken(response);
        throw new IdentityRequestError(rejected ? 'invalid-session' : 'unavailable',
          rejected ? 'Supabase session is expired or invalid.' :
            'Account verification is temporarily unavailable. Please retry.', 'response', response.status);
      }
      return await response.json() as BackendIdentity;
    };
    // Also bounds response-body parsing and fetch implementations that ignore abort.
    return await Promise.race([aborted, request()]);
  } catch (error) {
    if (error instanceof IdentityRequestError) throw error;
    throw new IdentityRequestError('unavailable', 'Account verification is temporarily unavailable. Please retry.', 'network');
  } finally {
    window.clearTimeout(timer);
    options.signal?.removeEventListener('abort', cancel);
    controller.signal.removeEventListener('abort', onAbort);
  }
}
