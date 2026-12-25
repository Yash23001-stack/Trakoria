// BUG-026: saving or deleting must not show the full-screen loading state,
// which remounted the dashboard and sent the user back to Overview.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTransactions } from '../../hooks/useTransactions';
import {
  createSecureBudget, createSecureTransaction, deleteSecureBudget, deleteSecureTransaction,
  fetchSecureDashboardData, updateSecureBudget, updateSecureTransaction,
} from '../../services/api';
import type { DashboardData } from '../../types/transaction';

vi.mock('../../services/api', () => ({
  fetchSecureDashboardData: vi.fn(), createSecureTransaction: vi.fn(),
  deleteSecureTransaction: vi.fn(), updateSecureTransaction: vi.fn(),
  createSecureBudget: vi.fn(), updateSecureBudget: vi.fn(), deleteSecureBudget: vi.fn(),
}));

const data = (rows: number): DashboardData => ({
  transactions: Array.from({ length: rows }, (_, i) => ({
    id: `t${i}`, date: '2026-12-01', category: 'food', amount: '1.00', note: '', type: 'expense',
  })),
  config: { currency: '₹', month: '2026-12', monthlyBudget: '0.00', budgets: {} },
});
const period = { month: '2026-12', today: '2026-12-19' };

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

function setup() {
  return renderHook(() => useTransactions('synthetic-token', 'user-a', period));
}

beforeEach(() => {
  vi.resetAllMocks();
  for (const fn of [createSecureTransaction, deleteSecureTransaction, updateSecureTransaction,
    createSecureBudget, updateSecureBudget, deleteSecureBudget]) {
    vi.mocked(fn).mockResolvedValue(undefined as never);
  }
});

describe('mutations reload quietly', () => {
  it.each([
    ['addTransaction', (h: ReturnType<typeof useTransactions>) => h.addTransaction({ type: 'expense', category: 'food', amount: '1.00', date: '2026-12-19', note: '' })],
    ['editTransaction', (h: ReturnType<typeof useTransactions>) => h.editTransaction('t0', { amount: '2.00' })],
    ['removeTransaction', (h: ReturnType<typeof useTransactions>) => h.removeTransaction('t0')],
    ['addBudget', (h: ReturnType<typeof useTransactions>) => h.addBudget({ category: 'food', amount: '10.00', period: 'monthly', start_date: '2026-12-01' })],
    ['editBudget', (h: ReturnType<typeof useTransactions>) => h.editBudget('b1', { category: 'food', amount: '20.00', period: 'monthly', start_date: '2026-12-01' })],
    ['removeBudget', (h: ReturnType<typeof useTransactions>) => h.removeBudget('b1')],
  ])('%s never shows the full-screen loading state and refreshes the data', async (_name, run) => {
    const reload = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockResolvedValueOnce(data(1)).mockReturnValueOnce(reload.promise);
    const { result } = setup();
    await waitFor(() => expect(result.current.loading).toBe(false));

    let pending!: Promise<unknown>;
    act(() => { pending = run(result.current); });
    // The reload is in flight: the dashboard must stay mounted (no loading state).
    await waitFor(() => expect(fetchSecureDashboardData).toHaveBeenCalledTimes(2));
    expect(result.current.loading).toBe(false);
    expect(result.current.txns).toHaveLength(1);

    await act(async () => { reload.resolve(data(2)); await pending; });
    expect(result.current.loading).toBe(false);
    expect(result.current.txns).toHaveLength(2);
  });

  it('the explicit retry still shows the loading state', async () => {
    const retry = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockRejectedValueOnce(new Error('offline')).mockReturnValueOnce(retry.promise);
    const { result } = setup();
    await waitFor(() => expect(result.current.error).toBe('offline'));
    let pending!: Promise<boolean>;
    act(() => { pending = result.current.refresh(); });
    await waitFor(() => expect(result.current.loading).toBe(true));
    await act(async () => { retry.resolve(data(1)); await pending; });
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBeNull();
  });
});
