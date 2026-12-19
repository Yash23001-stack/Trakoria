// BUG-004: the API host (Render Free) sleeps when idle. A cold start can outlast one
// verification timeout, so timeouts (only) are retried automatically while the UI
// says the server is waking up, instead of showing a failure after 15 s.
import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AccountBoard from '../../components/auth/AccountBoard';
import { SLOW_NOTICE_MS, WAKE_RETRY_DELAY_MS, WAKE_RETRY_LIMIT, useBackendIdentity } from '../../auth/useBackendIdentity';
import { fetchAuthenticatedIdentity } from '../../services/api';
import { IdentityRequestError, isIdentityTimeout, requestIdentity } from '../../services/identity';

vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));

const identity = (id: string) => ({ user_id: id, email: `${id}@example.test` });
const timeout = () => new IdentityRequestError('unavailable', 'Account verification timed out. Please retry.', 'timeout');
const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('identity verification while the API host wakes up', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(fetchAuthenticatedIdentity).mockReset();
  });
  afterEach(() => vi.useRealTimers());

  it('retries timeouts and verifies on a later attempt without ever showing a failure', async () => {
    vi.mocked(fetchAuthenticatedIdentity)
      .mockRejectedValueOnce(timeout())
      .mockRejectedValueOnce(timeout())
      .mockResolvedValueOnce(identity('a'));
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await flush();
    expect(result.current.identityStatus).toBe('verifying');
    expect(result.current.identityWaking).toBe(true);
    expect(result.current.identityError).toBeNull();

    await advance(WAKE_RETRY_DELAY_MS);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
    expect(result.current.identityError).toBeNull();
    await advance(WAKE_RETRY_DELAY_MS);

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

  it('gives up after the retry budget and shows the retryable failure', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(timeout());
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    for (let i = 0; i < WAKE_RETRY_LIMIT; i += 1) {
      await flush();
      await advance(WAKE_RETRY_DELAY_MS);
    }
    await flush();
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(WAKE_RETRY_LIMIT + 1);
    expect(result.current.identityStatus).toBe('unavailable');
    expect(result.current.identityError).toMatch(/timed out/i);
    expect(result.current.identityWaking).toBe(false);
    await advance(60_000);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(WAKE_RETRY_LIMIT + 1);
  });

  it('a manual retry after giving up gets a fresh automatic budget', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(timeout());
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    for (let i = 0; i < WAKE_RETRY_LIMIT; i += 1) { await flush(); await advance(WAKE_RETRY_DELAY_MS); }
    await flush();
    expect(result.current.identityStatus).toBe('unavailable');
    vi.mocked(fetchAuthenticatedIdentity).mockReset();
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(timeout()).mockResolvedValueOnce(identity('a'));
    act(() => result.current.retryBackendIdentity());
    await flush();
    expect(result.current.identityWaking).toBe(true);
    await advance(WAKE_RETRY_DELAY_MS);
    expect(result.current.identityStatus).toBe('verified');
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a server error', new IdentityRequestError('unavailable', 'Account verification is temporarily unavailable. Please retry.', 'response'), 'unavailable'],
    ['a network failure', new IdentityRequestError('unavailable', 'Account verification is temporarily unavailable. Please retry.', 'network'), 'unavailable'],
    ['an invalid session', new IdentityRequestError('invalid-session', 'Supabase session is expired or invalid.', 'response'), 'invalid-session'],
  ])('does not auto-retry %s', async (_label, error, status) => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(error);
    const { result } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await flush();
    expect(result.current.identityStatus).toBe(status);
    await advance(30_000);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(1);
  });

  it('a pending wake retry never fires for a previous account', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(timeout()).mockResolvedValueOnce(identity('b'));
    const { result, rerender } = renderHook(({ token }) => useBackendIdentity(token), { initialProps: { token: 'synthetic-token-a' } });
    await flush();
    expect(result.current.identityWaking).toBe(true);
    rerender({ token: 'synthetic-token-b' });
    await flush();
    await advance(WAKE_RETRY_DELAY_MS * 5);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetchAuthenticatedIdentity).mock.calls.map(call => call[0])).toEqual(['synthetic-token-a', 'synthetic-token-b']);
    expect(result.current.backendIdentity?.user_id).toBe('b');
  });

  it('unmounting cancels a scheduled wake retry', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValue(timeout());
    const { unmount } = renderHook(() => useBackendIdentity('synthetic-token-a'));
    await flush();
    unmount();
    await advance(WAKE_RETRY_DELAY_MS * 5);
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(1);
  });
});

describe('timeout classification', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('marks a hanging request as a timeout and other failures as not', async () => {
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    const hanging = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 20 }).catch(e => e);
    expect(isIdentityTimeout(hanging)).toBe(true);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const server = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 1000 }).catch(e => e);
    expect(isIdentityTimeout(server)).toBe(false);
    expect(server.reason).toBe('response');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const network = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { timeoutMs: 1000 }).catch(e => e);
    expect(isIdentityTimeout(network)).toBe(false);
    expect(network.reason).toBe('network');

    const controller = new AbortController();
    controller.abort();
    vi.stubGlobal('fetch', vi.fn().mockReturnValue(new Promise(() => {})));
    const cancelled = await requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic', { signal: controller.signal }).catch(e => e);
    expect(isIdentityTimeout(cancelled)).toBe(false);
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
