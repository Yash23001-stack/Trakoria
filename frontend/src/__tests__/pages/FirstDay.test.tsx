// Beta milestone 2: what a new tester meets on the first day.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { AppConfig, Budget, Transaction } from '../../types/transaction';

const entry = (day: number, note: string): Transaction => (
  { id: note, date: `2026-10-${String(day).padStart(2, '0')}`, category: 'food', amount: '10.00', note, type: 'expense' });
const budget: Budget = { id: 'b', category: 'food', amount: '100.00', period: 'monthly', start_date: '2026-10-01', end_date: null, spent: '0.00', remaining: '100.00' };

function open(txns: Transaction[] = [], budgetItems: Budget[] = [], onDelete = vi.fn().mockResolvedValue(undefined)) {
  const config: AppConfig = { currency: '₹', month: '2026-10', monthlyBudget: '0.00', budgets: {}, budgetItems };
  const done = vi.fn().mockResolvedValue(undefined);
  const view = render(<DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={txns} config={config}
    financialError={null} identityVerified toast={null} onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done}
    onDeleteTransaction={onDelete} onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} />);
  return { ...view, onDelete };
}
const goTo = (name: RegExp) => fireEvent.click(within(screen.getByRole('navigation', { name: /^primary$/i })).getByRole('button', { name }));
const steps = () => screen.queryByRole('region', { name: /start with two steps/i });

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 9, 15, 12)); localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); localStorage.clear(); });

describe('first steps', () => {
  it('lead a new user to the entry form and the budgets', () => {
    open();
    fireEvent.click(within(steps()!).getByRole('button', { name: /add entry/i }));
    expect(screen.getByRole('dialog', { name: /add transaction/i })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(within(steps()!).getByRole('button', { name: /set budget/i }));
    expect(screen.getByLabelText(/start date/i)).toBeInTheDocument();
  });

  it('tick off the first entry and leave once there is a budget', () => {
    const { unmount } = open([entry(3, 'Lunch')]);
    expect(within(steps()!).getByText(/\(done\)/)).toBeInTheDocument();
    expect(within(steps()!).queryByRole('button', { name: /add entry/i })).not.toBeInTheDocument();
    unmount();
    open([entry(3, 'Lunch')], [budget]);
    expect(steps()).not.toBeInTheDocument();
  });

  it('stay hidden after the user hides them', () => {
    const { unmount } = open();
    fireEvent.click(screen.getByRole('button', { name: /hide first steps/i }));
    expect(steps()).not.toBeInTheDocument();
    unmount();
    open();
    expect(steps()).not.toBeInTheDocument();
  });
});

describe('transactions', () => {
  it('offers only date filters that work, and "Last 7 days" ends today (BUG-046)', () => {
    open([entry(8, 'Too old'), entry(9, 'First day'), entry(15, 'Today'), entry(16, 'Tomorrow')]);
    goTo(/transactions/i);
    fireEvent.click(screen.getByRole('button', { name: /date range/i }));
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((option) => option.textContent)).toEqual(['Whole month', 'Last 7 days', 'Today']);
    fireEvent.click(screen.getByRole('option', { name: /last 7 days/i }));
    for (const note of ['First day', 'Today']) expect(screen.getAllByText(note).length).toBeGreaterThan(0);
    for (const note of ['Too old', 'Tomorrow']) expect(screen.queryByText(note)).not.toBeInTheDocument();
  });

  it('sends one delete for a double tap, and allows another try after a failure (BUG-047)', async () => {
    let fail!: (error: Error) => void;
    const onDelete = vi.fn().mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; })).mockResolvedValue(undefined);
    open([entry(3, 'Lunch')], [], onDelete);
    goTo(/transactions/i);
    fireEvent.click(screen.getByRole('button', { name: /lunch/i }));
    fireEvent.click(screen.getByRole('button', { name: /^delete$/i }));
    const dialog = within(screen.getByRole('dialog'));
    const button = dialog.getByRole('button', { name: /^delete$/i });
    // One tick for both taps: the second arrives before React renders the disabled button.
    button.click();
    button.click();
    fireEvent.keyDown(document, { key: 'Escape' }); // the request is on its way: keep the dialog
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fail(new Error('Try later'));
    expect(await dialog.findByRole('alert')).toHaveTextContent('Try later');
    fireEvent.click(dialog.getByRole('button', { name: /^delete$/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onDelete).toHaveBeenCalledTimes(2);
  });

  it('gives Edit and Delete a comfortable height (BUG-048)', () => {
    open([entry(3, 'Lunch')]);
    goTo(/transactions/i);
    fireEvent.click(screen.getByRole('button', { name: /lunch/i }));
    for (const name of [/^edit$/i, /^delete$/i]) expect(screen.getByRole('button', { name })).toHaveClass('min-h-11');
  });

  it('shows Edit and Delete only for the entry that was tapped', () => {
    open([entry(3, 'Lunch'), entry(4, 'Dinner')]);
    goTo(/transactions/i);
    const row = (name: RegExp) => screen.getByRole('button', { name });
    const actions = () => screen.queryAllByRole('button', { name: /^(edit|delete)$/i });
    expect(actions()).toHaveLength(0);
    fireEvent.click(row(/lunch/i));
    expect(row(/lunch/i)).toHaveAttribute('aria-expanded', 'true');
    expect(actions()).toHaveLength(2);
    fireEvent.click(row(/dinner/i));
    expect(row(/lunch/i)).toHaveAttribute('aria-expanded', 'false');
    expect(actions()).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/^note/i)).toHaveValue('Dinner');
    fireEvent.click(screen.getByRole('button', { name: /^cancel/i }));
    fireEvent.click(row(/dinner/i));
    expect(actions()).toHaveLength(0);
  });
});
