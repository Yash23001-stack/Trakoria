// T-013 Phase 1: reads survive a waking host, within a fixed limit; nothing else is repeated.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiRequestError } from '../../services/http';
import { RETRY_MAX_DELAY_MS, RETRY_WINDOW_MS, backoffDelay, readWithRetry, waitAtMost } from '../../services/retry';

const down = () => new ApiRequestError('unavailable', 'synthetic outage', 502);

beforeEach(() => { vi.useFakeTimers(); vi.spyOn(Math, 'random').mockReturnValue(1); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('backoffDelay', () => {
  it('doubles from one second up to the cap', () => {
    expect([0, 1, 2, 3, 4, 5, 50].map((n) => backoffDelay(n, () => 1))).toEqual([1000, 2000, 4000, 8000, 15000, 15000, 15000]);
  });
  it('spreads waits between half and all of the step', () => {
    expect(backoffDelay(2, () => 0)).toBe(2000);
    expect(backoffDelay(2, () => 0.5)).toBe(3000);
  });
});

describe('readWithRetry', () => {
  it('returns a first success without waiting or announcing a retry', async () => {
    const onRetry = vi.fn();
    await expect(readWithRetry(async () => 'ok', { onRetry })).resolves.toBe('ok');
    expect(onRetry).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('recovers after temporary failures and announces each wait', async () => {
    const read = vi.fn().mockRejectedValueOnce(down()).mockRejectedValueOnce(down()).mockResolvedValue('ok');
    const onRetry = vi.fn();
    const result = readWithRetry(read, { onRetry });
    await vi.advanceTimersByTimeAsync(999);
    expect(read).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(read).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(2000);
    await expect(result).resolves.toBe('ok');
    expect(onRetry).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['session-expired', 'forbidden', 'not-found', 'conflict', 'rejected'] as const)('never repeats %s', async (failure) => {
    const read = vi.fn().mockRejectedValue(new ApiRequestError(failure, 'synthetic'));
    await expect(readWithRetry(read)).rejects.toMatchObject({ failure });
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not repeat an unexpected programming error', async () => {
    const read = vi.fn().mockRejectedValue(new Error('bug'));
    await expect(readWithRetry(read)).rejects.toThrow('bug');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([['fast failures', () => Promise.reject(down())], ['hanging requests', () => new Promise<never>(() => {})]])(
    'ends within the window for %s', async (_label, behaviour) => {
      const started = Date.now();
      let ended = 0;
      const read = vi.fn(behaviour);
      const result = readWithRetry(read).catch((error) => { ended = Date.now(); return error; });
      await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);
      expect(await result).toMatchObject({ failure: 'unavailable' });
      expect(ended - started).toBeLessThanOrEqual(RETRY_WINDOW_MS);
      const calls = read.mock.calls.length;
      expect(calls).toBeLessThan(12);
      await vi.advanceTimersByTimeAsync(RETRY_WINDOW_MS);
      expect(read).toHaveBeenCalledTimes(calls);
      expect(vi.getTimerCount()).toBe(0);
    });

  it('cancelling stops a pending retry at once', async () => {
    const controller = new AbortController();
    const read = vi.fn().mockRejectedValue(down());
    const result = readWithRetry(read, { signal: controller.signal }).catch((error) => error);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();
    expect(await result).toMatchObject({ name: 'AbortError' });
    await vi.advanceTimersByTimeAsync(RETRY_MAX_DELAY_MS);
    expect(read).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it('waitAtMost stops waiting at the limit and releases its timer when work is quicker', async () => {
  const slow = waitAtMost(new Promise(() => {}), 3000);
  await vi.advanceTimersByTimeAsync(3000);
  await expect(slow).resolves.toBeUndefined();
  await waitAtMost(Promise.resolve(), 3000);
  expect(vi.getTimerCount()).toBe(0);
});
