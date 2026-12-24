// T-013 Phase 1: the dashboard keeps figures through a failed refresh, and never shows
// zeros for a month that has not loaded.
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { AppConfig, Transaction } from '../../types/transaction';

const txns: Transaction[] = [{ id: 't1', date: '2026-10-11', category: 'food', amount: '320.00', note: 'Dinner', type: 'expense' }];
const config: AppConfig = { currency: '₹', month: '2026-10', monthlyBudget: '0.00', budgets: {}, budgetItems: [] };

function page(extra: Record<string, unknown> = {}) {
  const props = {
    accountBoard: null, accountEmail: 'synthetic@example.test', txns, config, selectedMonth: '2026-10', onMonthChange: vi.fn(),
    financialError: null, identityVerified: true, toast: null, onLogout: vi.fn(), onNotify: vi.fn(),
    onAddTransaction: vi.fn(), onUpdateTransaction: vi.fn(), onDeleteTransaction: vi.fn(), onRetryLoad: vi.fn(),
    onAddBudget: vi.fn(), onEditBudget: vi.fn(), onDeleteBudget: vi.fn(), onChangePassword: vi.fn(), ...extra,
  };
  const view = render(<DashboardPage {...props} />);
  return { ...props, update: (next: Record<string, unknown>) => view.rerender(<DashboardPage {...props} {...next} />) };
}
const open = (name: RegExp) => userEvent.setup().click(screen.getAllByRole('button', { name })[0]);

it('keeps loaded transactions visible with an out-of-date notice and a retry', async () => {
  const props = page({ financialError: "We couldn't reach the server." });
  await open(/transactions/i);
  expect(screen.getByText('Dinner')).toBeInTheDocument();
  expect(screen.getByRole('alert')).toHaveTextContent(/couldn't reach the server.*may be out of date/i);
  await userEvent.setup().click(screen.getByRole('button', { name: /try again/i }));
  expect(props.onRetryLoad).toHaveBeenCalledTimes(1);
});

it('says it is reconnecting instead of failing while retries continue', () => {
  page({ reconnecting: true });
  expect(screen.getByRole('status')).toHaveTextContent(/reconnecting.*may be out of date/i);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it.each([[null, /loading this month/i], ["We couldn't reach the server.", /couldn't load this month/i]])(
  'shows no figures for a month that is not loaded (error: %s)', async (financialError, title) => {
    page({ dataReady: false, financialError });
    for (const name of [/overview/i, /transactions/i, /budgets/i, /insights/i]) {
      await open(name);
      expect(screen.getByText(title)).toBeInTheDocument();
      for (const figure of screen.queryAllByText(/dinner|left to spend|entries analyzed|₹/i)) expect(figure).not.toBeVisible();
    }
    if (financialError) expect(screen.getByRole('alert')).not.toHaveTextContent(/out of date/i);
  });

it('keeps the search while another month loads', async () => {
  const view = page();
  await open(/transactions/i);
  await userEvent.setup().type(screen.getByPlaceholderText(/search/i), 'dinner');
  view.update({ dataReady: false, selectedMonth: '2026-11' });
  expect(screen.getByText(/loading this month/i)).toBeInTheDocument();
  view.update({ dataReady: true });
  expect(screen.getByPlaceholderText(/search/i)).toHaveValue('dinner');
  expect(screen.getByText('Dinner')).toBeVisible();
});
