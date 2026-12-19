import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTransactions } from '../../hooks/useTransactions';
import { fetchSecureDashboardData } from '../../services/api';
import { deferred } from '../../test/auth-fixtures';
import type { DashboardData } from '../../types/transaction';

vi.mock('../../services/api', () => ({
  fetchSecureDashboardData: vi.fn(), createSecureBudget: vi.fn(), createSecureTransaction: vi.fn(),
  deleteSecureBudget: vi.fn(), deleteSecureTransaction: vi.fn(), updateSecureTransaction: vi.fn(), updateSecureBudget: vi.fn(),
}));

function data(owner: 'A' | 'B'): DashboardData {
  return {
    transactions: [{ id: `synthetic-${owner}`, date: '2026-10-21', category: 'synthetic',
      amount: owner === 'A' ? 11 : 22, note: `${owner}-only synthetic transaction`, type: 'expense' }],
    config: { currency: `synthetic-${owner}`, monthlyBudget: owner === 'A' ? 111 : 222, budgets: { synthetic: owner === 'A' ? 11 : 22 } },
  };
}

function Probe({ account, tokenSuffix = '' }: { account: 'A' | 'B' | null; tokenSuffix?: string }) {
  const state = useTransactions(account ? `synthetic-token-${account}${tokenSuffix}` : null, account);
  return <>
    <output data-testid="transactions">{state.txns.map(txn => txn.note).join(',') || 'empty'}</output>
    <output data-testid="config">{JSON.stringify(state.config)}</output>
    <output data-testid="loading">{String(state.loading)}</output>
    <output data-testid="error">{state.error ?? 'no-error'}</output>
    <button onClick={() => void state.refresh()}>Refresh</button>
  </>;
}

beforeEach(() => { vi.resetAllMocks(); });
afterEach(() => { cleanup(); expect(fetch).not.toHaveBeenCalled(); });

describe('T-012 financial request account ownership (safe-state assertions)', () => {
  it('keeps B transactions and budgets when pending A resolves after B', async () => {
    const pendingA = deferred<DashboardData>();
    const pendingB = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockImplementation(async token => {
      if (token === 'synthetic-token-A') return pendingA.promise;
      if (token === 'synthetic-token-B') return pendingB.promise;
      throw new Error('Unexpected synthetic token');
    });
    const view = render(<Probe account="A" />);
    expect(fetchSecureDashboardData).toHaveBeenNthCalledWith(1, 'synthetic-token-A');
    view.rerender(<Probe account="B" />);
    expect(fetchSecureDashboardData).toHaveBeenNthCalledWith(2, 'synthetic-token-B');
    expect(screen.getByTestId('transactions')).toHaveTextContent('empty');
    await act(async () => { pendingB.resolve(data('B')); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    expect(screen.getByTestId('config')).toHaveTextContent(JSON.stringify(data('B').config));
    await act(async () => { pendingA.resolve(data('A')); });
    expect.soft(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    expect.soft(screen.getByTestId('config')).toHaveTextContent(JSON.stringify(data('B').config));
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    expect(screen.getByTestId('error')).toHaveTextContent('no-error');
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(2);
  });

  it('keeps logout empty when pending A resolves afterward', async () => {
    const pending = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValue(pending.promise);
    const view = render(<Probe account="A" />);
    expect(fetchSecureDashboardData).toHaveBeenCalledExactlyOnceWith('synthetic-token-A');
    view.rerender(<Probe account={null} />);
    expect(screen.getByTestId('transactions')).toHaveTextContent('empty');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
    const clearedConfig = screen.getByTestId('config').textContent;
    await act(async () => { pending.resolve(data('A')); });
    expect.soft(screen.getByTestId('transactions')).toHaveTextContent('empty');
    expect.soft(screen.getByTestId('config').textContent).toBe(clearedConfig);
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(1);
  });

  it('control: displays an unsuperseded request and clears it on logout', async () => {
    const pending = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValue(pending.promise);
    const view = render(<Probe account="A" />);
    await act(async () => { pending.resolve(data('A')); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('A-only synthetic transaction');
    expect(screen.getByTestId('config')).toHaveTextContent(JSON.stringify(data('A').config));
    view.rerender(<Probe account={null} />);
    expect(screen.getByTestId('transactions')).toHaveTextContent('empty');
    expect(screen.getByTestId('config')).not.toHaveTextContent('synthetic-A');
  });

  it('ignores an obsolete A error after B succeeds', async () => {
    const pendingA = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(pendingA.promise).mockResolvedValueOnce(data('B'));
    const view = render(<Probe account="A" />);
    await act(async () => { view.rerender(<Probe account="B" />); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    await act(async () => { pendingA.reject(new Error('Synthetic obsolete request failed')); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    expect(screen.getByTestId('config')).toHaveTextContent(JSON.stringify(data('B').config));
    expect(screen.getByTestId('error')).toHaveTextContent('no-error');
  });

  it('a newer refresh wins over an older request for the same account', async () => {
    const older = deferred<DashboardData>();
    const newer = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    render(<Probe account="A" />);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    const fresh = data('A');
    fresh.transactions[0].note = 'A latest synthetic transaction';
    await act(async () => { newer.resolve(fresh); });
    await act(async () => { older.resolve(data('A')); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('A latest synthetic transaction');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it('reports a current failure and supports retry with loading state', async () => {
    const failure = deferred<DashboardData>();
    const retry = deferred<DashboardData>();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(failure.promise).mockReturnValueOnce(retry.promise);
      render(<Probe account="A" />);
      await act(async () => { failure.reject(new Error('Synthetic current failure')); });
      expect(screen.getByTestId('error')).toHaveTextContent('Synthetic current failure');
      expect(screen.getByTestId('transactions')).toHaveTextContent('empty');
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
      fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
      // Keep the safety assertion while ensuring retry settles on failure too.
      expect.soft(screen.getByTestId('loading')).toHaveTextContent('true');
      await act(async () => { retry.resolve(data('A')); });
      expect(screen.getByTestId('transactions')).toHaveTextContent('A-only synthetic transaction');
      expect(screen.getByTestId('error')).toHaveTextContent('no-error');
      expect(screen.getByTestId('loading')).toHaveTextContent('false');
    } finally {
      consoleError.mockRestore();
    }
  });

  it.each(['success', 'error'] as const)('obsolete A %s cannot settle B loading or error state while B is pending', async outcome => {
    const pendingA = deferred<DashboardData>();
    const pendingB = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(pendingA.promise).mockReturnValueOnce(pendingB.promise);
    const view = render(<Probe account="A" />);
    view.rerender(<Probe account="B" />);
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(2);
    await act(async () => {
      if (outcome === 'success') pendingA.resolve(data('A'));
      else pendingA.reject(new Error('Synthetic obsolete A failure'));
    });
    // Soft assertions allow B's deferred request to settle even on a vulnerable implementation.
    expect.soft(screen.getByTestId('transactions')).toHaveTextContent('empty');
    expect.soft(screen.getByTestId('config')).not.toHaveTextContent('synthetic-A');
    expect.soft(screen.getByTestId('loading')).toHaveTextContent('true');
    expect.soft(screen.getByTestId('error')).toHaveTextContent('no-error');
    await act(async () => { pendingB.resolve(data('B')); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    expect(screen.getByTestId('loading')).toHaveTextContent('false');
  });

  it.each(['account-cycle', 'token-refresh'] as const)('old A request cannot overwrite a new A lifetime after %s', async transition => {
    const older = deferred<DashboardData>();
    const newer = deferred<DashboardData>();
    const middle = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(older.promise);
    const view = render(<Probe account="A" />);
    if (transition === 'account-cycle') {
      vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(middle.promise);
      view.rerender(<Probe account="B" />);
      await act(async () => { middle.resolve(data('B')); });
      expect(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    }
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(newer.promise);
    view.rerender(<Probe account="A" tokenSuffix={transition === 'token-refresh' ? '-refreshed' : ''} />);
    const fresh = data('A');
    fresh.transactions[0].note = 'A current lifetime synthetic transaction';
    fresh.config.monthlyBudget = 333;
    await act(async () => { newer.resolve(fresh); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('A current lifetime synthetic transaction');
    await act(async () => { older.resolve(data('A')); });
    expect.soft(screen.getByTestId('transactions')).toHaveTextContent('A current lifetime synthetic transaction');
    expect.soft(screen.getByTestId('config')).toHaveTextContent(JSON.stringify(fresh.config));
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(transition === 'account-cycle' ? 3 : 2);
  });

  it('isolation control: pending A completion after unmount cannot contaminate a separately mounted B consumer', async () => {
    const pending = deferred<DashboardData>();
    vi.mocked(fetchSecureDashboardData).mockReturnValueOnce(pending.promise).mockResolvedValueOnce(data('B'));
    const oldView = render(<Probe account="A" />);
    oldView.unmount();
    await act(async () => { render(<Probe account="B" />); });
    await act(async () => { pending.resolve(data('A')); });
    expect(screen.getByTestId('transactions')).toHaveTextContent('B-only synthetic transaction');
    expect(screen.getByTestId('config')).toHaveTextContent(JSON.stringify(data('B').config));
    expect(fetchSecureDashboardData).toHaveBeenCalledTimes(2);
  });
});
