import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useTransactions } from '../../hooks/useTransactions';
import { fetchSecureDashboardData } from '../../services/api';
import type { DashboardData, FinancialPeriod } from '../../types/transaction';

vi.mock('../../services/api', () => ({
  fetchSecureDashboardData: vi.fn(), createSecureTransaction: vi.fn(),
  deleteSecureTransaction: vi.fn(), updateSecureTransaction: vi.fn(),
  createSecureBudget: vi.fn(), updateSecureBudget: vi.fn(), deleteSecureBudget: vi.fn(),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((yes) => { resolve = yes; });
  return { promise, resolve };
}

const data = (month: string): DashboardData => ({
  transactions: [{ id: `txn-${month}`, date: `${month}-01`, category: 'food', amount: '1.00', note: '', type: 'expense' }],
  config: { currency: '₹', month, monthlyBudget: '0.00', budgets: {} },
});
const nov: FinancialPeriod = { month: '2026-11', today: '2026-12-19' };
const dec: FinancialPeriod = { month: '2026-12', today: '2026-12-19' };
const oct: FinancialPeriod = { month: '2026-10', today: '2026-12-19' };

type Props = { token: string | null; user: string | null; period?: FinancialPeriod };
function setup(initial: Props) {
  return renderHook(({ token, user, period }: Props) => useTransactions(token, user, period), { initialProps: initial });
}

beforeEach(() => vi.resetAllMocks());

describe('viewed-month period', () => {
  it('sends the period with the first request', async () => {
    vi.mocked(fetchSecureDashboardData).mockResolvedValue(data('2026-12'));
    const { result } = setup({ token: 'synthetic-a', user: 'a', period: dec });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(1);
    expect(fetchSecureDashboardData).toHaveBeenCalledWith('synthetic-a', dec);
  });

  it('reloads quietly when the month changes, keeping current data until the new month arrives', async () => {
    const next = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockResolvedValueOnce(data('2026-12')).mockReturnValueOnce(next.promise);
    const { result, rerender } = setup({ token: 'synthetic-a', user: 'a', period: dec });
    await waitFor(() => expect(result.current.config.month).toBe('2026-12'));

    rerender({ token: 'synthetic-a', user: 'a', period: nov });
    expect(fetchSecureDashboardData).toHaveBeenLastCalledWith('synthetic-a', nov);
    expect(result.current.loading).toBe(false); // no full-screen loading flash
    expect(result.current.config.month).toBe('2026-12');

    await act(async () => { next.resolve(data('2026-11')); await next.promise; });
    expect(result.current.config.month).toBe('2026-11');
    expect(result.current.txns.map((t) => t.id)).toEqual(['txn-2026-11']);
  });

  it('discards a slower response for a month the user already left', async () => {
    const slowNov = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData)
      .mockResolvedValueOnce(data('2026-12'))
      .mockReturnValueOnce(slowNov.promise)
      .mockResolvedValueOnce(data('2026-10'));
    const { result, rerender } = setup({ token: 'synthetic-a', user: 'a', period: dec });
    await waitFor(() => expect(result.current.config.month).toBe('2026-12'));

    rerender({ token: 'synthetic-a', user: 'a', period: nov });
    rerender({ token: 'synthetic-a', user: 'a', period: oct });
    await waitFor(() => expect(result.current.config.month).toBe('2026-10'));
    await act(async () => { slowNov.resolve(data('2026-11')); await slowNov.promise; });

    expect(result.current.config.month).toBe('2026-10');
  });

  it('does not refetch when the same period is passed again', async () => {
    vi.mocked(fetchSecureDashboardData).mockResolvedValue(data('2026-12'));
    const { result, rerender } = setup({ token: 'synthetic-a', user: 'a', period: dec });
    await waitFor(() => expect(result.current.loading).toBe(false));
    rerender({ token: 'synthetic-a', user: 'a', period: { ...dec } });
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(1);
  });

  it('an account switch together with a month change makes one request for the new owner', async () => {
    vi.mocked(fetchSecureDashboardData).mockResolvedValue(data('2026-12'));
    const { result, rerender } = setup({ token: 'synthetic-a', user: 'a', period: dec });
    await waitFor(() => expect(result.current.loading).toBe(false));

    rerender({ token: 'synthetic-b', user: 'b', period: nov });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(2);
    expect(fetchSecureDashboardData).toHaveBeenLastCalledWith('synthetic-b', nov);
  });

  it('without a period keeps the original single-argument request', async () => {
    vi.mocked(fetchSecureDashboardData).mockResolvedValue(data('2026-12'));
    const { result } = setup({ token: 'synthetic-a', user: 'a' });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(vi.mocked(fetchSecureDashboardData).mock.calls[0]).toEqual(['synthetic-a']);
  });
});
