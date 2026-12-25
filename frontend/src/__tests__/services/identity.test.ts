import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { identityTimeoutMs, requestIdentity } from '../../services/identity';
import { deferred } from '../../test/auth-fixtures';

const url = 'https://synthetic.invalid/api/auth/me';
beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('uses a bounded configurable default timeout', () => {
  expect(identityTimeoutMs(undefined)).toBe(45000);
  expect(identityTimeoutMs('25000')).toBe(25000);
  for (const value of ['0', '-1', 'Infinity', 'no', '60001']) expect(identityTimeoutMs(value)).toBe(45000);
});

it('times out and aborts a hanging fetch, without logging credentials', async () => {
  const log = vi.spyOn(console, 'error');
  const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
  vi.stubGlobal('fetch', fetchMock);
  const result = requestIdentity(url, 'synthetic-token', { timeoutMs: 100 });
  const assertion = expect(result).rejects.toMatchObject({ kind: 'unavailable', message: expect.stringMatching(/timed out/) });
  await vi.advanceTimersByTimeAsync(100);
  await assertion;
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  expect(log).not.toHaveBeenCalled(); log.mockRestore();
  expect(vi.getTimerCount()).toBe(0);
});

it('also bounds response body parsing', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: () => new Promise(() => {}) }));
  const result = requestIdentity(url, 'synthetic', { timeoutMs: 100 });
  const assertion = expect(result).rejects.toMatchObject({ kind: 'unavailable' });
  await vi.advanceTimersByTimeAsync(100); await assertion;
});

it('supports external cancellation and prevents a request when already cancelled', async () => {
  const fetchMock = vi.fn().mockReturnValue(new Promise(() => {}));
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  const result = requestIdentity(url, 'synthetic', { signal: controller.signal });
  const assertion = expect(result).rejects.toMatchObject({ kind: 'cancelled' });
  controller.abort(); await assertion;
  expect(fetchMock.mock.calls[0][1].signal.aborted).toBe(true);
  await expect(requestIdentity(url, 'synthetic', { signal: controller.signal })).rejects.toMatchObject({ kind: 'cancelled' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('allows a later retry after timeout and cleans up cancellation listeners', async () => {
  const pending = deferred<Response>();
  const fetchMock = vi.fn().mockReturnValueOnce(pending.promise)
    .mockResolvedValue({ ok: true, json: async () => ({ user_id: 'synthetic', email: null }) });
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  const remove = vi.spyOn(controller.signal, 'removeEventListener');
  const first = requestIdentity(url, 'synthetic', { signal: controller.signal, timeoutMs: 100 });
  const assertion = expect(first).rejects.toMatchObject({ kind: 'unavailable' });
  await vi.advanceTimersByTimeAsync(100); await assertion;
  await expect(requestIdentity(url, 'synthetic')).resolves.toEqual({ user_id: 'synthetic', email: null });
  expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
  expect(vi.getTimerCount()).toBe(0);
});

it.each([401, 503])('classifies HTTP %s safely', async status => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status }));
  await expect(requestIdentity(url, 'synthetic')).rejects.toMatchObject({ kind: status === 401 ? 'invalid-session' : 'unavailable' });
});

it('reports a network rejection without exposing upstream details', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Synthetic private upstream detail')));
  await expect(requestIdentity(url, 'synthetic')).rejects.toMatchObject({ kind: 'unavailable', message: expect.not.stringContaining('upstream detail') });
});
