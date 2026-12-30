import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import CategoryIcon from '../../components/ui/CategoryIcon';
import DashboardPage from '../../pages/DashboardPage';
import type { Transaction } from '../../types/transaction';
import { weekdayLabel } from '../../utils/date';

const entry = (id: string, date: string, note: string, category = 'food'): Transaction => ({ id, date, note, category, type: 'expense', amount: '100.00' });

function open(txns: Transaction[]) {
  const done = vi.fn().mockResolvedValue(undefined);
  render(<DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={txns} selectedMonth="2026-09" onMonthChange={vi.fn()}
    config={{ currency: '₹', month: '2026-09', monthlyBudget: '0.00', budgets: {}, budgetItems: [] }}
    financialError={null} identityVerified toast={null} onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done}
    onDeleteTransaction={done} onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} />);
  fireEvent.click(screen.getAllByRole('button', { name: /transactions/i })[0]);
}

describe('Transactions list', () => {
  it('names days in words and finds them by those words', () => {
    open([entry('a', '2026-09-28', 'Lunch'), entry('b', '2026-09-08', 'Dinner')]);
    expect(screen.getByRole('heading', { name: /^Mon, 28 Sept?$/ })).toBeInTheDocument();
    expect(screen.queryByText('2026-09-28')).toBeNull();
    const search = screen.getByPlaceholderText(/search transactions/i);
    fireEvent.change(search, { target: { value: '8 sep' } });
    expect(screen.getByRole('heading', { name: /^Tue, 8 Sept?$/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /^Mon, 28 Sept?$/ })).toBeNull();
    fireEvent.change(search, { target: { value: '2026-09-28' } });
    expect(screen.getByRole('heading', { name: /^Mon, 28 Sept?$/ })).toBeInTheDocument();
  });
});

describe('weekdayLabel', () => {
  it('is right at the edges of a month and in a leap year', () => {
    expect(weekdayLabel('2026-12-28')).toBe('Mon, 28 Dec');
    expect(weekdayLabel('2027-01-01')).toBe('Fri, 1 Jan');
    expect(weekdayLabel('2028-02-29')).toBe('Tue, 29 Feb');
  });
});

describe('CategoryIcon', () => {
  const drawn = (category: string) => render(<CategoryIcon category={category} income={false} />).container.querySelector('path')?.getAttribute('d');
  it('draws default categories, and a tag for any other name', () => {
    const tag = drawn('my own');
    expect(drawn('constructor')).toBe(tag);
    expect(drawn('Food')).not.toBe(tag);
  });
});
