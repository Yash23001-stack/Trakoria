import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTransactions } from '../../hooks/useTransactions';
import { createSecureTransaction, fetchSecureDashboardData } from '../../services/api';
import type { DashboardData } from '../../types/transaction';

vi.mock('../../services/api', () => ({
  fetchSecureDashboardData: vi.fn(), createSecureTransaction: vi.fn(),
  deleteSecureTransaction: vi.fn(), updateSecureTransaction: vi.fn(),
  createSecureBudget: vi.fn(), updateSecureBudget: vi.fn(), deleteSecureBudget: vi.fn(),
}));
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const data = (id: string): DashboardData => ({
  transactions: [{ id, date: '2026-10-21', category: 'Synthetic', amount: 1, note: '', type: 'expense' }],
  config: { currency: id, monthlyBudget: 1, budgets: {} },
});
const a = { token: 'synthetic-a', user: 'a' };
const b = { token: 'synthetic-b', user: 'b' };
const loggedOut = { token: null, user: null };
function setup() {
  return renderHook(({ token, user }: { token: string | null; user: string | null }) =>
    useTransactions(token, user), { initialProps: a as { token: string | null; user: string | null } });
}
beforeEach(() => vi.resetAllMocks());

describe('financial request ownership', () => {
  it.each([['switch', b], ['logout', loggedOut]] as const)(
    'ignores delayed user A data after %s', async (_name, next) => {
      const old = deferred<DashboardData>();
      vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(old.promise).mockResolvedValue(data('b'));
      const { result, rerender } = setup();
      rerender(next);
      if (next.user) await waitFor(() => expect(result.current.config.currency).toBe('b'));
      await act(async () => { old.resolve(data('a')); await old.promise; });
      expect(result.current.txns.map(item => item.id)).toEqual(next.user ? ['b'] : []);
      expect(result.current.config.currency).toBe(next.user ? 'b' : '₹');
      expect(result.current.loading).toBe(false);
      expect(result.current.error).toBeNull();
    });

  it('clears already loaded data immediately on account switch', async () => {
    vi.mocked(fetchSecureDashboardData).mockResolvedValueOnce(data('a'))
      .mockReturnValueOnce(deferred<DashboardData>().promise);
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.txns).toHaveLength(1));
    rerender(b);
    expect(result.current.txns).toEqual([]);
    expect(result.current.config.currency).toBe('₹');
    expect(result.current.loading).toBe(true);
  });

  it('ignores an earlier A lifetime after A to B to A', async () => {
    const old = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(data('b')).mockResolvedValueOnce(data('new-a'));
    const { result, rerender } = setup();
    rerender(b);
    rerender(a);
    await waitFor(() => expect(result.current.config.currency).toBe('new-a'));
    await act(async () => { old.resolve(data('old-a')); await old.promise; });
    expect(result.current.config.currency).toBe('new-a');
  });

  it('ignores stale failures without clearing a newer successful request', async () => {
    const old = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(old.promise).mockResolvedValue(data('b'));
    const { result, rerender } = setup();
    rerender(b);
    await waitFor(() => expect(result.current.config.currency).toBe('b'));
    await act(async () => { old.reject(new Error('Synthetic failure')); await old.promise.catch(() => {}); });
    expect(result.current.config.currency).toBe('b');
    expect(result.current.error).toBeNull();
    expect(result.current.loading).toBe(false);
  });

  it('keeps the newest same-owner refresh authoritative', async () => {
    const old = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(old.promise).mockResolvedValue(data('new'));
    const { result } = setup();
    await act(async () => { expect(await result.current.refresh()).toBe(true); });
    await act(async () => { old.resolve(data('old')); await old.promise; });
    expect(result.current.config.currency).toBe('new');
  });

  it('does not start an old mutation refresh after switching accounts', async () => {
    const mutation = deferred<boolean>();
    vi.mocked(createSecureTransaction).mockReturnValue(mutation.promise);
    vi.mocked(fetchSecureDashboardData).mockResolvedValueOnce(data('a')).mockResolvedValueOnce(data('b'));
    const { result, rerender } = setup();
    await waitFor(() => expect(result.current.config.currency).toBe('a'));
    let completion!: Promise<unknown>;
    act(() => { completion = result.current.addTransaction({ type: 'expense', category: 'Synthetic',
      amount: 1, date: '2026-10-21', note: '' }); });
    rerender(b);
    await waitFor(() => expect(result.current.config.currency).toBe('b'));
    await act(async () => { mutation.resolve(true); await completion; });
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(2);
    expect(result.current.config.currency).toBe('b');
  });

  it('ignores completion and retained refresh callbacks after unmount', async () => {
    const old = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValue(old.promise);
    const { result, unmount } = setup();
    const refresh = result.current.refresh;
    unmount();
    await act(async () => { old.resolve(data('a')); await old.promise; expect(await refresh()).toBe(false); });
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(1);
  });
});
