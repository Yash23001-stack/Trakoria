import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { AppConfig, Budget, Transaction } from '../../types/transaction';

// Synthetic data only. Figures are hand-checked in paise.
const txns: Transaction[] = [
  { id: 't1', date: '2026-10-03', category: 'food', amount: '1200.10', note: 'Groceries', type: 'expense' },
  { id: 't2', date: '2026-10-04', category: 'food', amount: '155.20', note: 'Lunch', type: 'expense' },
  { id: 't3', date: '2026-10-05', category: 'travel', amount: '880.00', note: 'Cab', type: 'expense' },
  { id: 't4', date: '2026-10-01', category: 'salary', amount: '50000.00', note: 'Salary', type: 'income' },
];

const food: Budget = {
  id: 'b-food', category: 'food', amount: '1000.00', period: 'monthly', start_date: '2026-01-01', end_date: null,
  spent: '1355.30', remaining: '-355.30', active: true, period_start: '2026-10-01', period_end: '2026-10-31',
};
const oldTrip: Budget = {
  id: 'b-trip', category: 'travel', amount: '5000.00', period: 'custom', start_date: '2026-03-01', end_date: '2026-03-31',
  spent: '0.00', remaining: '5000.00', active: false, period_start: null, period_end: null,
};

function config(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    currency: '₹',
    month: '2026-10',
    monthlyBudget: '1000.00',
    budgets: { food: '1000.00' },
    budgetItems: [food, oldTrip],
    summary: {
      income: '50000.00',
      expenses: '2235.30',
      monthly_budget_total: '1000.00',
      monthly_budget_spent: '1355.30',
      left_to_spend: '-355.30',
      spent_outside_budgets: '880.00',
      overlapping_budget_ids: [],
    },
    ...overrides,
  };
}

function renderPage(cfg: AppConfig, extra: Record<string, unknown> = {}) {
  const props = {
    accountBoard: null,
    accountEmail: 'synthetic@example.test',
    txns,
    config: cfg,
    financialError: null,
    identityVerified: true,
    toast: null,
    onLogout: vi.fn(), onNotify: vi.fn(),
    onAddTransaction: vi.fn().mockResolvedValue(undefined),
    onUpdateTransaction: vi.fn().mockResolvedValue(undefined),
    onDeleteTransaction: vi.fn().mockResolvedValue(undefined),
    onRetryLoad: vi.fn().mockResolvedValue(true),
    onAddBudget: vi.fn().mockResolvedValue(undefined),
    onEditBudget: vi.fn().mockResolvedValue(undefined),
    onDeleteBudget: vi.fn().mockResolvedValue(undefined),
    onChangePassword: vi.fn().mockResolvedValue(undefined),
    ...extra,
  };
  render(<DashboardPage {...props} />);
  return props;
}

describe('budget figures on the dashboard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('shows an honest over-budget state with the real percentage', () => {
    renderPage(config());
    expect(screen.getByText('Over by ₹355')).toBeInTheDocument();
    expect(screen.getByText('Over budget')).toBeInTheDocument();
    expect(screen.getByText('Budget 136% used')).toBeInTheDocument();
    expect(screen.getByText('1 monthly budget')).toBeInTheDocument();
  });

  const withSpend = (spent: string, left: string) => config({
    budgetItems: [{ ...food, spent, remaining: left }],
    summary: { ...config().summary!, monthly_budget_spent: spent, left_to_spend: left },
  });

  it('explains over pace with the real figures', () => {
    renderPage(withSpend('800.00', '200.00'));
    expect(screen.getByText('Over budget pace')).toBeInTheDocument();
    // 15 of 31 days: 48%. 800 / (15 / 31) = 1653.33.
    expect(screen.getByText("You've used 80% of your food budget, but only 48% of the month has passed. You're spending faster than planned. At this rate you would spend about ₹1,654.")).toBeInTheDocument();
    expect(screen.getByText('₹654 over budget at this rate. Leaves out spending outside budgets.')).toBeInTheDocument();
  });

  it('explains on pace, and shows the same label on the Budgets screen', async () => {
    const user = userEvent.setup();
    renderPage(withSpend('250.00', '750.00'));
    const sentence = "You've used 25% of your food budget, and 48% of the month has passed. At this rate you would stay within budget.";
    expect(screen.getByText('Within budget pace')).toBeInTheDocument();
    expect(screen.getByText(sentence)).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /budgets/i })[0]);
    expect(screen.getByText('Within budget pace')).toBeInTheDocument();
    expect(screen.getByText(sentence)).toBeInTheDocument();
  });

  it('does not call a future month finished (BUG-050)', () => {
    renderPage({ ...withSpend('0.00', '1000.00'), month: '2026-11' }, { selectedMonth: '2026-11', onMonthChange: vi.fn() });
    expect(screen.getByText('Not started')).toBeInTheDocument();
    expect(screen.getByText('Month 0% passed')).toBeInTheDocument();
    expect(screen.getByText("The month hasn't started yet.")).toBeInTheDocument();
  });

  it('lists spend outside budgets separately', () => {
    renderPage(config());
    expect(screen.getByText('Spent outside budgets').nextElementSibling).toHaveTextContent('₹880');
  });

  it('warns when monthly budgets overlap', () => {
    renderPage(config({ summary: { ...config().summary!, overlapping_budget_ids: ['b-food', 'b-food-2'] } }));
    expect(screen.getByRole('note')).toHaveTextContent(/more than one monthly budget/i);
  });

  it('falls back to active monthly budget items when no summary is sent', () => {
    renderPage(config({ summary: undefined }));
    expect(screen.getByText('Over by ₹355')).toBeInTheDocument();
    expect(screen.getByText('Spent outside budgets').nextElementSibling).toHaveTextContent('₹880');
  });

  it('ignores a summary that belongs to a different month than the one on screen', () => {
    renderPage(config({ month: '2026-09', summary: { ...config().summary!, left_to_spend: '999.00', monthly_budget_spent: '1.00' } }));
    // Recomputed from items for the viewed month, not the stale summary.
    expect(screen.getByText('Over by ₹355')).toBeInTheDocument();
  });

  it('uses the controlled month and reports changes', async () => {
    const user = userEvent.setup();
    const onMonthChange = vi.fn();
    renderPage(config(), { selectedMonth: '2026-10', onMonthChange });
    const select = screen.getByLabelText('Change month') as HTMLSelectElement;
    expect(select.value).toBe('2026-10');
    await user.selectOptions(select, '2026-09');
    expect(onMonthChange).toHaveBeenCalledWith('2026-09');
  });

  it('sums day totals exactly in the transaction list', async () => {
    const user = userEvent.setup();
    renderPage(config());
    await user.click(screen.getAllByRole('button', { name: /transactions/i })[0]);
    expect(screen.getByText('Spent ₹155 · Income ₹0')).toBeInTheDocument();
    expect(screen.getByText('-₹1,200.10')).toBeInTheDocument();
  });

  it('labels inactive budgets and shows the counting window on the Budgets screen', async () => {
    const user = userEvent.setup();
    renderPage(config());
    await user.click(screen.getAllByRole('button', { name: /budgets/i })[0]);
    expect(screen.getByText('₹355.30 over')).toBeInTheDocument();
    expect(screen.getByText(/Spent ₹1,355.30 · 136%/)).toBeInTheDocument();
    expect(screen.getByText('Counting 1 Oct 2026 to 31 Oct 2026')).toBeInTheDocument();
    expect(screen.getByText('Not active in this month')).toBeInTheDocument();
  });

  it('rejects inexact amounts in the add dialog without calling the API', async () => {
    const user = userEvent.setup();
    const props = renderPage(config());
    await user.click(screen.getAllByRole('button', { name: /^add/i })[0]);
    await user.type(screen.getByLabelText(/amount/i), '10.005');
    await user.click(screen.getByRole('button', { name: /save/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/at most two decimals/i);
    expect(props.onAddTransaction).not.toHaveBeenCalled();
  });
});
