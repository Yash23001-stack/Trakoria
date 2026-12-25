import { ApiRequestError, REQUEST_TIMEOUT_MS, isTemporaryFailure } from './http';

/** Total time for one read, including every attempt and wait. */
export const RETRY_WINDOW_MS = 90_000;
export const RETRY_BASE_MS = 1_000;
export const RETRY_MAX_DELAY_MS = 15_000;

export type RetryOptions = {
  signal?: AbortSignal;
  isRetryable?: (error: unknown) => boolean;
  /** Called before each wait, so the interface can say it is reconnecting. */
  onRetry?: () => void;
};

/** Exponential (1, 2, 4, 8, 15 s...) with jitter: between half and all of the step, so clients spread out. */
export function backoffDelay(attempt: number, random: () => number = Math.random): number {
  const step = Math.min(RETRY_MAX_DELAY_MS, RETRY_BASE_MS * 2 ** attempt);
  return step / 2 + random() * (step / 2);
}

function cancelled(): Error {
  return new DOMException('The read was cancelled.', 'AbortError');
}

/** Settles with the work, or rejects at the time limit or on cancellation. Always releases its timer. */
function limited<T>(work: Promise<T>, ms: number, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const finish = (settle: () => void) => {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      settle();
    };
    const onAbort = () => finish(() => reject(cancelled()));
    const timer = window.setTimeout(
      () => finish(() => reject(new ApiRequestError('unavailable', 'The server took too long to answer.'))), ms,
    );
    signal?.addEventListener('abort', onAbort, { once: true });
    work.then((value) => finish(() => resolve(value)), (error) => finish(() => reject(error)));
  });
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(cancelled()); return; }
    const onAbort = () => { window.clearTimeout(timer); reject(cancelled()); };
    const timer = window.setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Repeats a READ through temporary failures, within RETRY_WINDOW_MS.
 * Never pass a write: repeating one could change financial data twice.
 */
export async function readWithRetry<T>(read: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const { signal, isRetryable = isTemporaryFailure, onRetry } = options;
  const deadline = Date.now() + RETRY_WINDOW_MS;
  for (let attempt = 0; ; attempt += 1) {
    if (signal?.aborted) throw cancelled();
    try {
      return await limited(read(), Math.min(REQUEST_TIMEOUT_MS, deadline - Date.now()), signal);
    } catch (error) {
      const wait = backoffDelay(attempt);
      if (signal?.aborted || !isRetryable(error) || Date.now() + wait >= deadline) throw error;
      onRetry?.();
      await pause(wait, signal);
    }
  }
}

/** Waits for background work, but no longer than ms. The work itself continues. */
export async function waitAtMost(work: Promise<unknown>, ms: number): Promise<void> {
  let timer: number | undefined;
  const limit = new Promise<void>((resolve) => { timer = window.setTimeout(resolve, ms); });
  await Promise.race([work, limit]);
  window.clearTimeout(timer);
}
