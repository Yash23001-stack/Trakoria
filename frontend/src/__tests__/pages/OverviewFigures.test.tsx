import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DashboardPage from '../../pages/DashboardPage';
import type { AppConfig, Budget, Transaction } from '../../types/transaction';

// Synthetic data only. Expected figures are worked out by hand, in rupees. October 2026 has 31 days.
type Entry = [category: string, amount: string, day?: number];
type Limit = [category: string, amount: string, spent: string, remaining: string];

const date = (day: number) => `2026-10-${String(day).padStart(2, '0')}`;
const noop = vi.fn().mockResolvedValue(undefined);

function show({ income = [], expenses = [], limits = [], today = new Date(2026, 9, 15, 12), summary }: {
  income?: string[]; expenses?: Entry[]; limits?: Limit[]; today?: Date; summary?: AppConfig['summary'];
}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(today);
  const txns: Transaction[] = [
    ...income.map((amount, i) => ({ id: `i${i}`, date: date(1), category: 'salary', amount, note: '', type: 'income' })),
    ...expenses.map(([category, amount, day = 2], i) => ({ id: `e${i}`, date: date(day), category, amount, note: '', type: 'expense' })),
  ];
  const budgetItems: Budget[] = limits.map(([category, amount, spent, remaining], i) => ({
    id: `b${i}`, category, amount, spent, remaining, period: 'monthly', start_date: '2026-01-01', end_date: null,
    active: true, period_start: date(1), period_end: date(31),
  }));
  render(<DashboardPage
    accountBoard={null} txns={txns} config={{ currency: '₹', month: '2026-10', monthlyBudget: '0.00', budgets: {}, budgetItems, summary }}
    selectedMonth="2026-10" onMonthChange={vi.fn()} financialError={null} identityVerified toast={null} onLogout={vi.fn()} onNotify={vi.fn()}
    onAddTransaction={noop} onUpdateTransaction={noop} onDeleteTransaction={noop} onRetryLoad={noop}
    onAddBudget={noop} onEditBudget={noop} onDeleteBudget={noop} onChangePassword={noop}
  />);
}

const cash = () => screen.getByRole('region', { name: 'Net cash flow' });
const headline = () => within(cash()).getByRole('heading').textContent;
const budget = () => screen.getByRole('region', { name: 'Budget remaining' });
/** The amount on a line of a card, or null when the line is not shown. */
function line(card: HTMLElement, label: string): string | null {
  const term = within(card).queryAllByRole('term').find((item) => item.firstChild?.textContent === label);
  return term?.nextElementSibling?.textContent ?? null;
}

describe('Overview figures', () => {
  afterEach(() => vi.useRealTimers());

  it('1. income greater than expenses', () => {
    show({ income: ['5000.00'], expenses: [['food', '1200.00']] });
    expect(line(cash(), 'Income')).toBe('₹5,000');
    expect(line(cash(), 'Total expenses')).toBe('₹1,200');
    expect(headline()).toBe('You earned ₹3,800 more than you spent');
  });

  it('2. income equal to expenses', () => {
    show({ income: ['1200.00'], expenses: [['food', '1200.00']] });
    expect(headline()).toBe('You spent exactly what you earned');
  });

  it('3. expenses greater than income', () => {
    show({ income: ['1000.00'], expenses: [['food', '1200.00']] });
    expect(headline()).toBe('You spent ₹200 more than you earned');
  });

  it('4. budgeted expenses only', () => {
    show({ income: ['5000.00'], expenses: [['food', '400.00']], limits: [['food', '1000.00', '400.00', '600.00']] });
    expect(within(budget()).getByText('₹600')).toBeInTheDocument();
    expect(line(budget(), 'Spent within budgets')).toBe(line(cash(), 'Total expenses'));
    expect(line(budget(), 'Spent outside budgets')).toBeNull();
  });

  it('5. expenses outside budgets only', () => {
    show({ income: ['5000.00'], expenses: [['travel', '700.00']], limits: [['food', '1000.00', '0.00', '1000.00']] });
    expect(within(budget()).getAllByText('₹1,000')).toHaveLength(2); // remaining, and the whole budget
    expect(line(budget(), 'Spent within budgets')).toBe('₹0');
    expect(line(budget(), 'Spent outside budgets')).toBe('₹700');
    expect(line(budget(), 'Projected budget spending')).toBeNull();
    expect(budget()).toHaveTextContent("You haven't used any of your food budget yet.");
  });

  it('6 and 17. both kinds of spending: negative cash flow while a budget remains', () => {
    show({
      income: ['10000.00'], expenses: [['food', '6000.00'], ['travel', '4500.00']], limits: [['food', '9000.00', '6000.00', '3000.00']],
      today: new Date(2026, 9, 29, 12),
    });
    expect(line(cash(), 'Total expenses')).toBe('₹10,500'); // 6,000 + 4,500
    expect(line(budget(), 'Total budget')).toBe('₹9,000');
    expect(line(budget(), 'Spent within budgets')).toBe('₹6,000');
    expect(line(budget(), 'Spent outside budgets')).toBe('₹4,500');
    expect(headline()).toBe('You spent ₹500 more than you earned');
    expect(cash()).toHaveTextContent('₹4,500 of your spending was outside your monthly budgets.');
    expect(within(budget()).getByText('Within budget pace')).toBeInTheDocument();
    // 6,000 / 29 x 31, without the 4,500 outside.
    expect(line(budget(), 'Projected budget spending')).toBe('₹6,414');
    expect(budget()).toHaveTextContent('₹2,586 under budget at this rate. Leaves out spending outside budgets.');
  });

  it('17b. gives the other reason when the budgets themselves exceed the income', () => {
    show({ income: ['1000.00'], expenses: [['food', '1500.00'], ['travel', '100.00']], limits: [['food', '3000.00', '1500.00', '1500.00']] });
    expect(headline()).toBe('You spent ₹600 more than you earned');
    expect(cash()).toHaveTextContent('Your monthly budgets add up to more than your income.');
  });

  it('17c. does not blame spending when no income was added', () => {
    show({ expenses: [['food', '400.00']], limits: [['food', '1000.00', '400.00', '600.00']] });
    expect(headline()).toBe('You spent ₹400');
    expect(cash()).toHaveTextContent('No income added for this month yet.');
    expect(cash()).not.toHaveTextContent('more than you earned');
  });

  it('7. no budgets', () => {
    show({ income: ['1000.00'], expenses: [['food', '1200.00']] });
    expect(within(budget()).getByText('No budget')).toBeInTheDocument();
    expect(within(budget()).queryAllByRole('term')).toHaveLength(0);
    expect(cash()).not.toHaveTextContent('monthly budgets');
  });

  it('8. no transactions', () => {
    show({ limits: [['food', '1000.00', '0.00', '1000.00']] });
    expect(cash()).toHaveTextContent('No income or expenses this month yet');
    expect(line(budget(), 'Projected budget spending')).toBeNull();
  });

  it('9. zero budget', () => {
    show({ expenses: [['food', '400.00']], limits: [['food', '0.00', '400.00', '-400.00']] });
    expect(within(budget()).getByText('No budget')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/NaN|Infinity/);
  });

  it('10. expenses exactly equal to budget', () => {
    show({ income: ['5000.00'], expenses: [['food', '1000.00']], limits: [['food', '1000.00', '1000.00', '0.00']] });
    expect(within(budget()).getByText('₹0')).toBeInTheDocument();
    expect(budget()).toHaveTextContent('Any more spending will go over it.');
  });

  it('11 and 18. over budget with positive cash flow', () => {
    show({ income: ['5000.00'], expenses: [['food', '1300.00']], limits: [['food', '1000.00', '1300.00', '-300.00']] });
    expect(within(budget()).getByText('Over by ₹300')).toBeInTheDocument();
    expect(within(budget()).getByText('Over budget')).toBeInTheDocument();
    expect(headline()).toBe('You earned ₹3,700 more than you spent');
    expect(cash()).toHaveTextContent('You are ₹300 over your monthly budgets.');
  });

  it('18b. over budget pace with positive cash flow', () => {
    show({ income: ['5000.00'], expenses: [['food', '800.00']], limits: [['food', '1000.00', '800.00', '200.00']] });
    expect(headline()).toBe('You earned ₹4,200 more than you spent');
    expect(cash()).toHaveTextContent('You are using your monthly budgets faster than planned.');
  });

  it('12. several budgets: the parts add up to the totals', () => {
    show({
      income: ['9000.00'], expenses: [['food', '400.00'], ['fuel', '250.00'], ['bills', '1100.00'], ['travel', '50.00']],
      limits: [['food', '1000.00', '400.00', '600.00'], ['fuel', '500.00', '250.00', '250.00'], ['bills', '1000.00', '1100.00', '-100.00']],
    });
    expect(line(budget(), 'Total budget')).toBe('₹2,500');
    expect(line(budget(), 'Spent within budgets')).toBe('₹1,750');
    expect(line(budget(), 'Spent outside budgets')).toBe('₹50');
    expect(line(cash(), 'Total expenses')).toBe('₹1,800');
    expect(within(budget()).getByText('₹750')).toBeInTheDocument();
  });

  const steady = { income: ['5000.00'], expenses: [['food', '450.00', 1]] as Entry[], limits: [['food', '1000.00', '450.00', '550.00']] as Limit[] };

  it('13. mid-month projection', () => {
    show(steady);
    expect(line(budget(), 'Projected budget spending')).toBe('₹930'); // 450 / 15 x 31
  });

  it.each([1, 3])('14. makes no projection or judgement on day %i', (day) => {
    show({ ...steady, today: new Date(2026, 9, day, 12) });
    expect(within(budget()).getByText('Too early to tell')).toBeInTheDocument();
    expect(line(budget(), 'Projected budget spending')).toBeNull();
    expect(cash()).not.toHaveTextContent('faster than planned');
  });

  it('14b. starts on day 4', () => {
    show({ ...steady, today: new Date(2026, 9, 4, 12) });
    expect(line(budget(), 'Projected budget spending')).toBe('₹3,488'); // 450 / 4 x 31, rounded up
    expect(budget()).toHaveTextContent('you would spend about ₹3,488');
  });

  it('15. last day: nothing left to project', () => {
    show({ ...steady, today: new Date(2026, 9, 31, 23, 59) });
    expect(within(budget()).getByText('Within budget pace')).toBeInTheDocument();
    expect(budget()).toHaveTextContent('100% of the month has passed. You are within budget.');
    expect(line(budget(), 'Projected budget spending')).toBeNull();
  });

  it('16. a past month shows the result, not a projection', () => {
    show({ ...steady, today: new Date(2026, 11, 1, 12) });
    expect(within(budget()).getByText('Within budget')).toBeInTheDocument();
    expect(budget()).toHaveTextContent('The month has finished. You used 45% of your food budget.');
    expect(line(budget(), 'Projected budget spending')).toBeNull();
  });

  it('does not treat rent dated later this month as daily spending (BUG-052)', () => {
    show({
      expenses: [['rent', '12000.00', 28], ['rent', '100.00', 2]], limits: [['rent', '15000.00', '12100.00', '2900.00']],
      today: new Date(2026, 9, 10, 12),
    });
    expect(line(budget(), 'Projected budget spending')).toBe('₹12,310'); // 100 / 10 x 31 + 12,000
    expect(within(budget()).getByText('Within budget pace')).toBeInTheDocument();
    expect(budget()).toHaveTextContent('This includes ₹12,000 dated after today.');
  });

  it('keeps other spending visible when two budgets share a category (BUG-051)', () => {
    show({
      income: ['1000.00'], expenses: [['food', '800.00'], ['travel', '500.00']],
      limits: [['food', '1000.00', '800.00', '200.00'], ['food', '1000.00', '800.00', '200.00']],
    });
    expect(line(budget(), 'Spent outside budgets')).toBe('₹500');
    expect(line(budget(), 'Spent within budgets')).toBe('₹800');
  });

  it.each([
    ['this API', '800.00', '700.00', '500.00'],
    ['an older API, which counted twice', '1600.00', '-100.00', '-300.00'],
  ])('claims no overspending that did not happen when two budgets share a category (QA-01): %s', (_name, spent, left, outside) => {
    show({
      expenses: [['food', '800.00'], ['travel', '500.00']],
      limits: [['food', '1000.00', '800.00', '200.00'], ['food', '500.00', '800.00', '-300.00']],
      summary: {
        income: '0.00', expenses: '1300.00', monthly_budget_total: '1500.00', monthly_budget_spent: spent,
        left_to_spend: left, spent_outside_budgets: outside, overlapping_budget_ids: ['b0', 'b1'],
      },
      today: new Date(2026, 9, 29, 12),
    });
    expect(within(budget()).getByText('₹700')).toBeInTheDocument();
    expect(line(budget(), 'Total budget')).toBe('₹1,500');
    expect(line(budget(), 'Spent within budgets')).toBe('₹800');
    expect(line(budget(), 'Spent outside budgets')).toBe('₹500');
    expect(line(budget(), 'Projected budget spending')).toBe('₹855'); // 800 / 29 x 31
    expect(within(budget()).getByRole('note')).toHaveTextContent('Their limits are added together, and each expense is counted once.');
    expect(cash()).not.toHaveTextContent('over your monthly budgets');
    expect(screen.getByText('₹300 over · 160% used')).toBeInTheDocument(); // the smaller budget still says so
  });

  it('never shows a small difference as zero', () => {
    show({ income: ['100.00'], expenses: [['food', '100.30']] });
    expect(headline()).toBe('You spent ₹0.30 more than you earned');
  });

  it('leads with one message and keeps the budget working behind a control', () => {
    show({ income: ['1000.00'], expenses: [['food', '1500.00']], limits: [['food', '3000.00', '1500.00', '1500.00']] });
    const details = within(budget()).getByText('How this is worked out').closest('details')!;
    expect(details.open).toBe(false);
    expect(details).toHaveTextContent('Spent within budgets');
    expect(within(budget()).getByText('₹1,500 left · 50% used')).toBeInTheDocument();
  });
});
