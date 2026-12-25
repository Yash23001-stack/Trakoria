// BUG-004 and T-013 Phase 1: the API host (Render Free) sleeps when idle, and waking it
// can time out or return 429/502. Temporary failures are retried within one time limit
// while the UI says the server is waking up. An invalid session is never retried.
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AccountBoard from '../../components/auth/AccountBoard';
import { SLOW_NOTICE_MS, useBackendIdentity } from '../../auth/useBackendIdentity';
import { fetchAuthenticatedIdentity } from '../../services/api';
import { IdentityRequestError, isTemporaryIdentityFailure, requestIdentity } from '../../services/identity';
import { RETRY_MAX_DELAY_MS, RETRY_WINDOW_MS } from '../../services/retry';

vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));

const identity = (id: string) => ({ user_id: id, email: `${id}@example.test` });
const timeout = () => new IdentityRequestError('unavailable', 'Account verification timed out. Please retry.', 'timeout');
const unavailable = (reason: 'response' | 'network', status?: number) => (
  new IdentityRequestError('unavailable', 'Account verification is temporarily unavailable. Please retry.', reason, status));
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('identity verification while the API host wakes up', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(1); // full waits: 1, 2, 4, 8, 15 s
    vi.mocked(fetchAuthenticatedIdentity).mockReset();
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

  it.each([
    ['timeouts', () => timeout()],
    ['HTTP 429', () => unavailable('response', 429)],
    ['HTTP 502', () => unavailable('response', 502)],
    ['HTTP 503', () => unavailable('response', 503)],
    ['HTTP 504', () => unavailable('response', 504)],
    ['connection failures', () => unavailable('network')],
  ])('retries %s and verifies without ever showing a failure', async (_label, failure) => {
    vi.mocked(fetchAuthenticatedIdentity)
      .mockRejectedValueOnce(failure())
      .mockRejectedValueOnce(failure())
      .mockResolvedValueOnce(identity('a'));
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await flush();
    expect(result.current.identityStatus).toBe('verifying');
    expect(result.current.identityWaking).toBe(true);
    expect(result.current.identityError).toBeNull();

    await advance(1_000);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
    expect(result.current.identityError).toBeNull();
    await advance(2_000);

    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(3);
    expect(result.current.identityStatus).toBe('verified');
    expect(result.current.identityWaking).toBe(false);
    expect(result.current.backendIdentity?.user_id).toBe('a');
  });

  it('shows the waking notice only after the first request has been slow for a while', async () => {
    let resolve!: (value: ReturnType<typeof identity>) => void;
    vi.mocked(fetchAuthenticatedIdentity).mockReturnValueOnce(new Promise(r => { resolve = r; }));
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await advance(SLOW_NOTICE_MS - 1);
    expect(result.current.identityWaking).toBe(false);
    await advance(1);
    expect(result.current.identityWaking).toBe(true);
    expect(result.current.identityLoading).toBe(true);
    await act(async () => { resolve(identity('a')); });
    expect(result.current.identityStatus).toBe('verified');
    expect(result.current.identityWaking).toBe(false);
  });

  it('gives up within the time limit and shows the retryable failure', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(timeout());
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await advance(RETRY_WINDOW_MS);
    const calls = vi.mocked(fetchAuthenticatedIdentity).mock.calls.length;
    expect(calls).toBeGreaterThan(3);
    expect(calls).toBeLessThan(12);
    expect(result.current.identityStatus).toBe('unavailable');
    expect(result.current.identityError).toMatch(/timed out/i);
    expect(result.current.identityWaking).toBe(false);
    await advance(RETRY_WINDOW_MS);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(calls);
  });

  it('a manual retry after giving up gets a fresh automatic budget', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(timeout());
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await advance(RETRY_WINDOW_MS);
    expect(result.current.identityStatus).toBe('unavailable');
    vi.mocked(fetchAuthenticatedIdentity).mockReset();
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(timeout()).mockResolvedValueOnce(identity('a'));
    act(() => result.current.retryBackendIdentity());
    await flush();
    expect(result.current.identityWaking).toBe(true);
    await advance(1_000);
    expect(result.current.identityStatus).toBe('verified');
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['an unexpected server error', unavailable('response', 500), 'unavailable'],
    ['an invalid session', new IdentityRequestError('invalid-session', 'Supabase session is expired or invalid.', 'response', 401), 'invalid-session'],
  ])('does not auto-retry %s', async (_label, error, status) => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(error);
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await flush();
    expect(result.current.identityStatus).toBe(status);
    await advance(RETRY_WINDOW_MS);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(1);
  });

  it('a pending wake retry never fires for a previous account', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(timeout()).mockResolvedValueOnce(identity('b'));
    const { result, rerender } = renderHook(({ token }) => useBackendIdentity(token), { initialProps: { token: 'synthetic-token-a' } });
    await flush();
    expect(result.current.identityWaking).toBe(true);
    rerender({ token: 'synthetic-token-b' });
    await flush();
    await advance(RETRY_MAX_DELAY_MS * 2);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetchAuthenticatedIdentity).mock.calls.map(call => call[0])).toEqual(['synthetic-token-a', 'synthetic-token-b']);
    expect(result.current.backendIdentity?.user_id).toBe('b');
  });

  it('unmounting cancels a scheduled wake retry', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(timeout());
    const { unmount } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await flush();
    unmount();
    await advance(RETRY_MAX_DELAY_MS * 2);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(1);
  });
});

describe('carrying an identity across a token renewal', () => {
  beforeEach(() => { vi.mocked(fetchAuthenticatedIdentity).mockReset(); });

  it('never pairs one user with another user\'s token or an anonymous state, not even for one render', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockResolvedValueOnce(identity('a')).mockReturnValue(new Promise(() => {}));
    const renders: [string | undefined, string | undefined][] = [];
    const { rerender } = renderHook(({ token, user }: { token?: string; user?: string }) => {
      const state = useBackendIdentity(token, user);
      renders.push([user, state.backendIdentity?.user_id]);
      return state;
    }, { initialProps: { token: 'token-a', user: 'a' } as { token?: string; user?: string } });
    await flush();
    expect(renders.at(-1)).toEqual(['a', 'a']);
    rerender({ token: 'token-a-renewed', user: 'a' });
    expect(renders.at(-1)).toEqual(['a', 'a']); // the same user keeps it
    rerender({ token: 'token-b', user: 'b' });
    rerender({ token: undefined, user: undefined });
    rerender({ token: 'token-a-again', user: 'a' });
    expect(renders.filter(([user, shown]) => shown !== undefined && shown !== user)).toEqual([]);
    expect(renders.at(-1)).toEqual(['a', undefined]); // after leaving, it starts from nothing
  });
});

describe('failure classification', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('treats timeouts, 503 and network failures as temporary, but not cancellation or 401', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    const hanging = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 20 }).catch(e => e);
    expect(hanging.reason).toBe('timeout');
    expect(isTemporaryIdentityFailure(hanging)).toBe(true);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const server = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 1000 }).catch(e => e);
    expect(isTemporaryIdentityFailure(server)).toBe(true);
    expect(server).toMatchObject({ reason: 'response', status: 503 });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));
    const invalid = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 1000 }).catch(e => e);
    expect(isTemporaryIdentityFailure(invalid)).toBe(false);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const network = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 1000 }).catch(e => e);
    expect(isTemporaryIdentityFailure(network)).toBe(true);
    expect(network.reason).toBe('network');

    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    const cancelled = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { signal: controller.signal }).catch(e => e);
    expect(isTemporaryIdentityFailure(cancelled)).toBe(false);
    expect(cancelled.kind).toBe('cancelled');
  });
});

describe('AccountBoard waking notice', () => {
  const props = {
    email: 'synthetic@example.test', identity: null, identityError: null, identityLoading: true,
    onLogout: vi.fn(), onChangePassword: vi.fn(),
  };

  it('explains the wait while the server wakes up', () => {
    render(<AccountBoard {...props} identityWaking />);
    expect(screen.getByRole('status')).toHaveTextContent(/waking up the server/i);
    expect(screen.getByRole('status')).toHaveTextContent(/up to a minute.*sign-in is safe/i);
    expect(screen.queryByText(/checking account access/i)).not.toBeInTheDocument();
  });

  it('keeps the short message for a normal check', () => {
    render(<AccountBoard {...props} />);
    expect(screen.getByText(/checking account access/i)).toBeInTheDocument();
    expect(screen.queryByText(/waking up the server/i)).not.toBeInTheDocument();
  });
});
