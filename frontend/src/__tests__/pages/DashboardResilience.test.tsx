// T-013 Phase 1: the dashboard keeps figures through a failed refresh, and never shows
// zeros for a month that has not loaded.
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import { ApiRequestError } from '../../services/http';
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

const amount = () => screen.getByRole('spinbutton');
async function submit(onAddTransaction: ReturnType<typeof vi.fn>) {
  const props = page({ onAddTransaction, onCloseEntryForm: vi.fn() });
  await open(/^add/i);
  await userEvent.setup().type(amount(), '10');
  await open(/save entry/i);
  return props as typeof props & { onCloseEntryForm: ReturnType<typeof vi.fn> };
}

it('closing after an unconfirmed save ends that entry and does not offer it again', async () => {
  const props = await submit(vi.fn().mockRejectedValue(new ApiRequestError('unavailable', 'Synthetic unconfirmed')));
  expect(await screen.findByText('Synthetic unconfirmed')).toBeInTheDocument();
  expect(amount()).toHaveValue(10); // still there for saving again
  await userEvent.setup().keyboard('{Escape}');
  expect(props.onCloseEntryForm).toHaveBeenCalledTimes(1);
  await open(/^add/i);
  expect(amount()).toHaveValue(null);
  expect(screen.queryByText('Synthetic unconfirmed')).not.toBeInTheDocument();
});

it('closing after a plain refusal keeps what was typed', async () => {
  await submit(vi.fn().mockRejectedValue(new ApiRequestError('rejected', 'Synthetic refusal', 422)));
  await screen.findByText('Synthetic refusal');
  await userEvent.setup().keyboard('{Escape}');
  await open(/^add/i);
  expect(amount()).toHaveValue(10);
});

it('a late answer for a closed form does not disturb the next entry', async () => {
  let finish!: () => void;
  await submit(vi.fn().mockReturnValue(new Promise<void>((resolve) => { finish = resolve; })));
  await userEvent.setup().keyboard('{Escape}');
  await open(/^add/i);
  await userEvent.setup().type(amount(), '25');
  await act(async () => { finish(); });
  expect(screen.getByRole('dialog')).toBeInTheDocument();
  expect(amount()).toHaveValue(25);
});

it.each([['added', 'Transaction added'], ['already-saved', 'Already saved. Nothing was added twice.']])(
  'tells the user what happened: %s', async (result, message) => {
    const props = await submit(vi.fn().mockResolvedValue(result));
    expect(props.onNotify).toHaveBeenCalledWith(message);
  });
