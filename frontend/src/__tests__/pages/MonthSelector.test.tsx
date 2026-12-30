import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import TransactionCalendar from '../../components/TransactionCalendar';
import DashboardPage from '../../pages/DashboardPage';
import type { Transaction } from '../../types/transaction';

const entry = (id: string, date: string, note: string): Transaction => ({ id, date, note, category: 'food', type: 'expense', amount: '100.00' });
const txns: Transaction[] = [entry('a', '2026-10-05', 'Lunch'), entry('b', '2026-10-11', 'Dinner'), entry('c', '2026-09-20', 'Groceries'),
  entry('d', '2026-10-28', 'Rent'), { ...entry('e', '2026-10-01', 'Salary'), type: 'income' }];

function App() {
  const [month, setMonth] = useState('2026-10');
  const done = vi.fn().mockResolvedValue(undefined);
  return <DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={txns} selectedMonth={month} onMonthChange={setMonth}
    config={{ currency: '₹', month, monthlyBudget: '0.00', budgets: {}, budgetItems: [] }}
    financialError={null} identityVerified toast={null} onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done}
    onDeleteTransaction={done} onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} onExport={vi.fn()} />;
}

const go = (name: string) => fireEvent.click(within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('button', { name }));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const month = () => screen.queryByRole('button', { name: /^change month/i });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 9, 15, 12));
  render(<App />);
});
afterEach(() => vi.useRealTimers());

describe('Month selector', () => {
  it.each(['Overview', 'Transactions', 'Budgets', 'Insights'])('changes the month on %s', (name) => {
    go(name);
    press('Previous month');
    expect(month()).toHaveTextContent(/^Sept? 2026$/);
    press('Next month');
    expect(month()).toHaveTextContent(/^Oct 2026$/);
  });

  it.each(['Data', 'Settings', 'Help & feedback'])('is not on %s, and the month is kept', (name) => {
    press('Previous month');
    go(name);
    expect(month()).toBeNull();
    expect(screen.queryByRole('button', { name: /previous month|next month/i })).toBeNull();
    expect(screen.getByRole('button', { name: '+ Add' })).toBeInTheDocument();
    go('Transactions');
    expect(month()).toHaveTextContent(/^Sept? 2026$/);
    expect(screen.getByText('Groceries')).toBeInTheDocument();
  });

  it('Data says which month the budget figures in the backup are for', () => {
    press('Previous month');
    go('Data');
    expect(screen.getByRole('button', { name: /^JSON.*budget figures for Sept? 2026/ })).toBeInTheDocument();
  });
});

describe('Month list', () => {
  const dialog = () => screen.queryByRole('dialog', { name: 'Choose a month' });

  it('opens on the chosen year and goes to any month in another', () => {
    fireEvent.click(month()!);
    expect(screen.getByRole('button', { name: 'October 2026' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'October 2026' })).toHaveAttribute('aria-pressed', 'true');
    press('Previous year');
    press('March 2025');
    expect(dialog()).toBeNull();
    expect(month()).toHaveTextContent('Mar 2025');
    expect(month()).toHaveFocus();
  });

  it('goes back to this month, and offers that only from another one', () => {
    fireEvent.click(month()!);
    expect(screen.queryByRole('button', { name: 'Go to this month' })).toBeNull();
    press('January 2026');
    fireEvent.click(month()!);
    press('Go to this month');
    expect(month()).toHaveTextContent('Oct 2026');
  });

  it('closes with Escape or a tap outside, without a change', () => {
    fireEvent.click(month()!);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(dialog()).toBeNull();
    fireEvent.click(month()!);
    fireEvent.pointerDown(document.body);
    expect(dialog()).toBeNull();
    expect(month()).toHaveTextContent('Oct 2026');
  });
});

describe('Transactions calendar', () => {
  beforeEach(() => go('Transactions'));

  it('shows one day, and the whole month when that day is tapped again', () => {
    press(/^2026-10-05/);
    expect(screen.getByText('Lunch')).toBeInTheDocument();
    expect(screen.queryByText('Dinner')).toBeNull();
    press(/^2026-10-05.*selected$/);
    expect(screen.getByText('Dinner')).toBeInTheDocument();
  });

  it('a chosen day does not empty another month, and is back with its own month', () => {
    press(/^2026-10-05/);
    press('Previous month');
    expect(screen.getByText('Groceries')).toBeInTheDocument();
    expect(screen.queryByText('Active:')).toBeNull();
    expect(screen.queryByRole('button', { name: /selected$/ })).toBeNull();
    press('Next month');
    expect(screen.getByRole('button', { name: /^2026-10-05.*selected$/ })).toBeInTheDocument();
    expect(screen.queryByText('Dinner')).toBeNull();
  });

  it('marks income, today, and lets a day ahead be chosen only when it has an entry', () => {
    expect(screen.getByRole('button', { name: '2026-10-01, no expenses, income ₹100' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^2026-10-15/ })).toHaveAttribute('aria-current', 'date');
    expect(screen.getByRole('button', { name: /^2026-10-27/ })).toBeDisabled();
    press(/^2026-10-28/);
    expect(screen.getByText('Rent')).toBeInTheDocument();
    expect(screen.queryByText('Lunch')).toBeNull();
  });

  it('sums up the month, then the chosen day, and goes back', () => {
    const summary = within(screen.getByRole('region', { name: 'Calendar summary' }));
    expect(summary.getByText('Whole month')).toBeInTheDocument();
    expect(summary.getByText('₹300')).toBeInTheDocument(); // Lunch, Dinner and the rent dated ahead
    expect(summary.getByText('13 days without spending')).toBeInTheDocument(); // of 15 so far
    press(/^2026-10-05/);
    expect(summary.getByRole('heading', { name: 'Mon, 5 Oct' })).toBeInTheDocument();
    expect(summary.getAllByText('₹100')).toHaveLength(1);
    expect(summary.getByText('1 entry on this day')).toBeInTheDocument();
    press('Show all days');
    expect(summary.getByText('Whole month')).toBeInTheDocument();
    expect(screen.getByText('Dinner')).toBeInTheDocument();
  });

  it('colours days by rank, equal amounts alike', () => {
    cleanup();
    const day = (n: number, amount: string): Transaction => ({ ...entry(String(n), `2026-10-0${n}`, 'x'), amount });
    render(<TransactionCalendar txns={[day(1, '10'), day(2, '20'), day(3, '20'), day(4, '17000')]} selectedMonth="2026-10" selectedDay="" onSelect={vi.fn()} />);
    const shade = (n: number) => /bg-heat-\d/.exec(screen.getByRole('button', { name: new RegExp(`^2026-10-0${n}`) }).className)?.[0];
    expect([1, 2, 3, 4].map(shade)).toEqual(['bg-heat-1', 'bg-heat-2', 'bg-heat-2', 'bg-heat-3']);
  });

  it('a day without entries says so and offers a way back', () => {
    press('2026-10-07, no expenses');
    expect(screen.getByText('No transactions match these filters')).toBeInTheDocument();
    press('Clear filters');
    expect(screen.getByText('Lunch')).toBeInTheDocument();
  });
});
