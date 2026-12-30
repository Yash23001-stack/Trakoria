import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import InsightsScreen from '../../pages/dashboard/InsightsScreen';
import type { Budget, DashboardData, Transaction } from '../../types/transaction';

const row = (id: string, date: string, amount: string, category: string, type = 'expense'): Transaction => ({ id, date, amount, category, note: id, type });
const txns = [
  row('Flat', '2026-12-05', '100.00', 'rent'), row('Lunch', '2026-12-07', '20.00', 'food'), row('Dinner', '2026-12-08', '30.00', 'food'),
  row('Trip', '2026-12-20', '40.00', 'travel'), row('Pay', '2026-12-01', '150.00', 'salary', 'income'),
];
const budget = (category: string, amount: string, spent: string, remaining: string, active = true): Budget => ({
  id: category, category, amount, spent, remaining, active, period: 'monthly', start_date: '2026-12-01', period_start: '2026-12-01', period_end: '2026-12-31', spent_after_today: '0.00',
});
const budgets = [budget('food', '60.00', '50.00', '10.00'), budget('rent', '90.00', '100.00', '-10.00'), budget('travel', '100.00', '40.00', '60.00'), budget('old', '10.00', '10.00', '0.00', false)];
const november: DashboardData = { transactions: [row('Old', '2026-11-03', '70.00', 'rent'), row('Gym', '2026-11-04', '25.00', 'health')], config: { currency: '₹', monthlyBudget: '0.00', budgets: {} } };

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 10, 12)); });
afterEach(() => vi.useRealTimers());

const card = (name: RegExp) => screen.getByRole('button', { name });
function open(name: RegExp, region: string, props: Partial<Parameters<typeof InsightsScreen>[0]> = {}) {
  render(<InsightsScreen txns={txns} budgets={budgets} selectedMonth="2026-12" {...props} />);
  fireEvent.click(card(name));
  return within(screen.getByRole('region', { name: region }));
}

it('names each budget at risk, worst first, and says why', () => {
  const onOpen = vi.fn();
  const panel = open(/budgets at risk.*2 of 3/i, 'Budgets at risk', { onOpen });
  expect(panel.getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent).filter((text) => !text?.startsWith('Largest'))).toEqual(['rent', 'food']);
  expect(panel.getByText(/spent ₹10 more than your rent budget/i)).toBeInTheDocument();
  expect(panel.getByText(/used 83% of your food budget, but only 32% of the month/i)).toBeInTheDocument();
  expect(panel.getByText('Dinner')).toBeInTheDocument();
  expect(panel.queryByText('Trip')).toBeNull();
  expect(panel.getByText('Not at risk: travel (40% used).')).toBeInTheDocument();
  fireEvent.click(panel.getByRole('button', { name: 'Go to budgets' }));
  expect(onOpen).toHaveBeenCalledWith('budgets');
});

it('shows the sum behind the average and leaves out later entries', () => {
  const panel = open(/average per day/i, 'How the average is worked out');
  expect(panel.getByText(/₹150 spent ÷ 10 days = ₹15 a day\. 7 days without spending count too\. ₹40 dated after today is left out/)).toBeInTheDocument();
  expect(panel.getByText('Average without it').closest('li')).toHaveTextContent('₹5');
});

it('sets income against spending', () => {
  const panel = open(/overspent/i, 'Income compared with spending');
  expect(panel.getByText(/₹150 income − ₹190 spent = ₹40 overspent/)).toBeInTheDocument();
  expect(panel.getByText('salary').closest('li')).toHaveTextContent('₹150');
});

it('shows what changed since last month, also a category that stopped', async () => {
  render(<InsightsScreen txns={txns} budgets={[]} selectedMonth="2026-12" loadMonth={vi.fn().mockResolvedValue(november)} />);
  fireEvent.click(await screen.findByRole('button', { name: /^spent.*₹55 more than 1-10 Nov/i }));
  const panel = within(screen.getByRole('region', { name: 'What you spent' }));
  expect(panel.getByText('health').closest('li')).toHaveTextContent('₹25 then, ₹0 now-₹25');
  expect(panel.getByText(/₹40 dated after today is not compared/)).toBeInTheDocument();
});

it('opens one at a time and closes again', () => {
  open(/^spent/i, 'What you spent');
  expect(card(/^spent/i)).toHaveAttribute('aria-expanded', 'true');
  fireEvent.click(card(/average per day/i));
  expect(screen.queryByRole('region', { name: 'What you spent' })).toBeNull();
  fireEvent.click(card(/average per day/i));
  expect(screen.queryByRole('region', { name: 'How the average is worked out' })).toBeNull();
});

it('explains an empty card', () => {
  expect(open(/budgets at risk/i, 'Budgets at risk', { budgets: [] }).getByText(/no active budgets/i)).toBeInTheDocument();
});
