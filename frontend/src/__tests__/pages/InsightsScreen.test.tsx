import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import InsightsScreen from '../../pages/dashboard/InsightsScreen';
import type { DashboardData, Transaction } from '../../types/transaction';

const row = (id: string, date: string, amount: string, category: string, type = 'expense'): Transaction => ({ id, date, amount, category, note: id, type });
const december = [row('Flat', '2026-12-05', '100.00', 'rent'), row('Lunch', '2026-12-07', '20.00', 'food'), row('Pay', '2026-12-01', '500.00', 'salary', 'income')];
const month = (transactions: Transaction[]): DashboardData => ({ transactions, config: { currency: '₹', monthlyBudget: '0.00', budgets: {} } });

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 10, 12)); });
afterEach(() => vi.useRealTimers());

it('shows where money went, compared with the same days last month', async () => {
  const loadMonth = vi.fn().mockResolvedValue(month([row('Old', '2026-11-03', '70.00', 'rent'), row('Late', '2026-11-25', '900.00', 'rent')]));
  render(<InsightsScreen txns={december} budgets={[]} selectedMonth="2026-12" loadMonth={loadMonth} />);
  expect(screen.getByText(/comparing with november/i)).toBeInTheDocument();
  expect(await screen.findByText('₹50 more than 1-10 Nov')).toBeInTheDocument();
  expect(loadMonth).toHaveBeenCalledExactlyOnceWith('2026-11');
  expect(screen.getByText('₹30 more than 1-10 Nov')).toBeInTheDocument(); // rent
  expect(screen.getByText('83% · 1 entry')).toBeInTheDocument();
});

it('still works when last month cannot be loaded', async () => {
  render(<InsightsScreen txns={december} budgets={[]} selectedMonth="2026-12" loadMonth={vi.fn().mockRejectedValue(new Error('offline'))} />);
  expect(await screen.findByText(/november could not be loaded/i)).toBeInTheDocument();
  expect(screen.getByText('Where your money went')).toBeInTheDocument();
});

it('ignores a slow answer for a month the user has left', async () => {
  let answer!: (data: DashboardData) => void;
  const loadMonth = vi.fn().mockReturnValueOnce(new Promise((resolve) => { answer = resolve; })).mockResolvedValue(month([]));
  const view = render(<InsightsScreen txns={december} budgets={[]} selectedMonth="2026-12" loadMonth={loadMonth} />);
  view.rerender(<InsightsScreen txns={[row('Nov', '2026-11-05', '5.00', 'food')]} budgets={[]} selectedMonth="2026-11" loadMonth={loadMonth} />);
  expect(await screen.findByText('Nothing spent in October')).toBeInTheDocument();
  await act(async () => { answer(month([row('X', '2026-11-03', '70.00', 'rent')])); });
  expect(screen.getByText('Nothing spent in October')).toBeInTheDocument();
});

it('reads each day with the keyboard and offers a table', async () => {
  const user = userEvent.setup();
  render(<InsightsScreen txns={december} budgets={[]} selectedMonth="2026-12" />);
  const chart = screen.getByRole('slider', { name: /spending by day/i });
  expect(chart).toHaveAttribute('aria-valuetext', '5 Dec: ₹100');
  chart.focus();
  await user.keyboard('{ArrowRight}{ArrowRight}');
  expect(chart).toHaveAttribute('aria-valuetext', '7 Dec: ₹20');
  expect(screen.getByRole('table', { hidden: true })).toHaveTextContent(/5 Dec₹100.*7 Dec₹20/);
});

it('says so when the month has no entries, and shows no zeros', () => {
  render(<InsightsScreen txns={[]} budgets={[]} selectedMonth="2026-12" />);
  expect(screen.getByText(/no entries in december yet/i)).toBeInTheDocument();
  expect(screen.queryByText(/₹/)).not.toBeInTheDocument();
});

it('drops the old comparison at once when another month is chosen', async () => {
  const loadMonth = vi.fn().mockResolvedValueOnce(month([row('Old', '2026-11-03', '70.00', 'rent')])).mockReturnValue(new Promise(() => {}));
  const view = render(<InsightsScreen txns={december} budgets={[]} selectedMonth="2026-12" loadMonth={loadMonth} />);
  await screen.findByText('₹50 more than 1-10 Nov');
  view.rerender(<InsightsScreen txns={[row('Nov', '2026-11-05', '5.00', 'food')]} budgets={[]} selectedMonth="2026-11" loadMonth={loadMonth} />);
  expect(screen.getByText(/comparing with october/i)).toBeInTheDocument();
  expect(screen.queryByText(/more than|less than/i)).not.toBeInTheDocument();
});
