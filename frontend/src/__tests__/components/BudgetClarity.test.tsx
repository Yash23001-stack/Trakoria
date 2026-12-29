import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import BudgetManager from '../../components/BudgetManager';
import type { Budget } from '../../types/transaction';

// TTU-001 phase 2. Synthetic data only; today is Thursday 15 October 2026.
const food: Budget = {
  id: 'b-food', category: 'food', amount: '1000.00', period: 'monthly', start_date: '2026-10-01', end_date: null,
  spent: '800.00', remaining: '200.00', active: true, period_start: '2026-10-01', period_end: '2026-10-31',
};

function open(budgets: Budget[] = [], save = vi.fn().mockResolvedValue(undefined)) {
  const props = { budgets, txns: [], onAddBudget: save, onEditBudget: save, onDeleteBudget: vi.fn().mockResolvedValue(undefined) };
  return { save, ...render(<BudgetManager {...props} />), props };
}
const choosePeriod = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.click(screen.getByRole('button', { name: 'Budget period' }));
  await user.click(screen.getByRole('option', { name }));
};

describe('budget clarity', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 12, 0, 0));
  });
  afterEach(() => vi.useRealTimers());

  it('tells a new user what a budget is and what will happen, then confirms the save', async () => {
    const user = userEvent.setup();
    const { save } = open();
    expect(screen.getByText(/the most you want to spend on one category/i)).toBeInTheDocument();
    expect(screen.queryByText(/what does budget pace/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/start date/i)).not.toBeVisible();

    await user.type(screen.getByLabelText(/amount/i), '5000');
    expect(screen.getByText(/each month you plan to spend up to ₹5,000 on food\. expenses from 1 Oct 2026 count, including ones you already added/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /add budget/i }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ category: 'food', amount: '5000.00', period: 'monthly', start_date: '2026-10-01', end_date: null }));
    expect(await screen.findByText('Your food budget is saved.')).toBeInTheDocument();
  });

  it('describes each period and asks for dates only when needed', async () => {
    const user = userEvent.setup();
    open();
    await choosePeriod(user, 'Weekly');
    expect(screen.getByText('Starts again every Monday')).toBeInTheDocument();
    expect(screen.getByText(/expenses from 12 Oct 2026 count/i)).toBeInTheDocument();
    await choosePeriod(user, 'Yearly');
    expect(screen.getByText(/expenses from 1 Jan 2026 count/i)).toBeInTheDocument();
    await choosePeriod(user, 'Custom');
    expect(screen.getByLabelText(/end date/i)).toBeVisible();
    await user.type(screen.getByLabelText(/amount/i), '10');
    await user.click(screen.getByRole('button', { name: /add budget/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/choose an end date/i);
    await choosePeriod(user, 'Monthly');
    await user.click(screen.getByRole('button', { name: /change dates/i }));
    expect(screen.getByLabelText(/start date/i)).toHaveFocus();
  });

  it.each(['0', '-5', '1.005', '1000000000'])('refuses the amount %s and keeps what was typed', async (amount) => {
    const user = userEvent.setup();
    const { save } = open();
    await user.type(screen.getByLabelText(/amount/i), amount);
    await user.click(screen.getByRole('button', { name: /add budget/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/greater than zero/i);
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/amount/i)).toHaveDisplayValue(amount);
  });

  it('keeps the form and claims no success when saving fails', async () => {
    const user = userEvent.setup();
    open([], vi.fn().mockRejectedValue(new Error('A budget for this category already exists.')));
    await user.type(screen.getByLabelText(/amount/i), '700');
    await user.click(screen.getByRole('button', { name: /add budget/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i);
    expect(screen.getByLabelText(/amount/i)).toHaveValue(700);
    expect(screen.queryByText(/is saved/i)).not.toBeInTheDocument();
  });

  it('shows amount, spent, left, time and an explanation for a budget', () => {
    open([food]);
    const card = within(screen.getByRole('article'));
    for (const text of ['Over budget pace', '₹200 left', 'of ₹1,000 budget', 'Spent ₹800 · 80%', 'Month 48% passed', 'Counting 1 Oct 2026 to 31 Oct 2026']) {
      expect(card.getByText(text)).toBeInTheDocument();
    }
    expect(card.getByText(/80% of your food budget, but only 48% of the month has passed/i)).toBeInTheDocument();
    expect(card.getByRole('img')).toHaveAccessibleName('food budget usage: 80% spent, 48% of the time passed');
    expect(screen.getByText(/what does budget pace mean/i)).toBeInTheDocument();
  });

  it('shows no pace for a budget outside this month or without an end', () => {
    open([
      { ...food, active: false, period_start: null, period_end: null },
      { ...food, id: 'b-open', period: 'custom', period_end: '9999-12-30' },
    ]);
    expect(screen.getByText('Not active in this month')).toBeInTheDocument();
    expect(screen.getByText('Counting from 1 Oct 2026, no end date')).toBeInTheDocument();
    expect(screen.queryByText('Over budget pace')).not.toBeInTheDocument();
  });

  it('moves to the form once when editing starts, not on every refresh', async () => {
    const user = userEvent.setup();
    const { rerender, props } = open([food]);
    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    expect(screen.getByRole('heading', { name: 'Change your food budget' })).toHaveFocus();
    await user.click(screen.getByLabelText(/amount/i));
    rerender(<BudgetManager {...props} budgets={[{ ...food }]} />);
    expect(screen.getByLabelText(/amount/i)).toHaveFocus();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));
    await user.click(screen.getByRole('button', { name: /new budget/i }));
    expect(screen.getByRole('heading', { name: 'New budget' })).toHaveFocus();
  });

  it('survives a year that is still being typed', async () => {
    const user = userEvent.setup();
    open([food]);
    await user.click(screen.getByRole('button', { name: /^edit$/i }));
    await user.clear(screen.getByLabelText(/start date/i));
    expect(screen.getByRole('heading', { name: 'Change your food budget' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /update budget/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/choose a start date/i);
  });
});
