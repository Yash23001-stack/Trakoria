import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { Transaction } from '../../types/transaction';

const entry = (id: string, date: string, note: string): Transaction => ({ id, date, note, category: 'food', type: 'expense', amount: '100.00' });
const txns = [entry('a', '2026-10-05', 'Lunch'), entry('b', '2026-10-11', 'Dinner'), entry('c', '2026-09-20', 'Groceries')];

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
const month = () => screen.queryByLabelText('Change month') as HTMLSelectElement | null;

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
    expect(month()).toHaveValue('2026-09');
    press('Next month');
    expect(month()).toHaveValue('2026-10');
  });

  it.each(['Data', 'Settings', 'Help & feedback'])('is not on %s, and the month is kept', (name) => {
    press('Previous month');
    go(name);
    expect(month()).toBeNull();
    expect(screen.queryByRole('button', { name: /previous month|next month/i })).toBeNull();
    expect(screen.getByRole('button', { name: '+ Add' })).toBeInTheDocument();
    go('Transactions');
    expect(month()).toHaveValue('2026-09');
    expect(screen.getByText('Groceries')).toBeInTheDocument();
  });

  it('Data says which month the budget figures in the backup are for', () => {
    press('Previous month');
    go('Data');
    expect(screen.getByRole('button', { name: /^JSON.*budget figures for Sept? 2026/ })).toBeInTheDocument();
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

  it('a day without entries says so and offers a way back', () => {
    press('2026-10-07, no expenses');
    expect(screen.getByText('No transactions match these filters')).toBeInTheDocument();
    press('Clear filters');
    expect(screen.getByText('Lunch')).toBeInTheDocument();
  });
});
