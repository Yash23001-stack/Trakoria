/**
 * What went wrong with an API request, in terms the interface can act on.
 * - session-expired: the API judged the session itself invalid (401 only)
 * - unavailable: no usable answer. The host, network or provider failed, so the
 *   session may be fine and a write may or may not have been stored
 */
export type ApiFailure = 'session-expired' | 'forbidden' | 'not-found' | 'conflict' | 'rejected' | 'unavailable';

export class ApiRequestError extends Error {
  constructor(
    public readonly failure: ApiFailure,
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

/** Every request ends within this time. A sleeping free host needs up to about a minute, over several tries. */
export const REQUEST_TIMEOUT_MS = 45_000;

/** Statuses sent by a waking, overloaded or unreachable host or provider. */
export const TEMPORARY_STATUSES: ReadonlySet<number> = new Set([429, 502, 503, 504]);

export function isTemporaryFailure(error: unknown): boolean {
  return error instanceof ApiRequestError && error.failure === 'unavailable';
}

/** True when a write may have been stored although no confirmation arrived. */
export function isUnconfirmedWrite(error: unknown): boolean {
  return error instanceof ApiRequestError && (error.failure === 'unavailable' || (error.status ?? 0) >= 500);
}

export type RequestMessages = {
  /** Shown when the API refused the request or failed in an unexpected way. */
  failed: string;
  /** Shown when no usable answer arrived. */
  unavailable?: string;
  notFound?: string;
  conflict?: string;
};

function failureFrom(status: number, messages: RequestMessages): ApiRequestError {
  if (status === 401) {
    return new ApiRequestError('session-expired', 'Your session has expired. Please sign in again.', status);
  }
  if (status === 403) {
    return new ApiRequestError('forbidden', 'Financial access is not authorized for this account.', status);
  }
  if (status === 404) return new ApiRequestError('not-found', messages.notFound ?? messages.failed, status);
  if (status === 409) return new ApiRequestError('conflict', messages.conflict ?? messages.failed, status);
  if (TEMPORARY_STATUSES.has(status)) {
    return new ApiRequestError('unavailable', messages.unavailable ?? messages.failed, status);
  }
  return new ApiRequestError('rejected', status >= 500 ? messages.unavailable ?? messages.failed : messages.failed, status);
}

type FetchOptions = NonNullable<Parameters<typeof fetch>[1]>;

/**
 * One request, never repeated here. `read` consumes the body inside the time limit.
 * Host error pages carry no CORS headers, so the browser often reports a 429 or 502
 * as a plain network failure; both therefore become "unavailable".
 */
export async function requestApi<T>(
  url: string, init: FetchOptions, messages: RequestMessages, read: (response: Response) => Promise<T> | T,
): Promise<T> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    if (!response.ok) throw failureFrom(response.status, messages);
    return await read(response);
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    throw new ApiRequestError('unavailable', messages.unavailable ?? messages.failed);
  }
}
