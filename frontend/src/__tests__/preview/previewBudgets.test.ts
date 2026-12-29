import { describe, expect, it } from 'vitest';
import type { Transaction } from '../../types/transaction';
import { previewConfig } from '../../preview/previewBudgets';
import { openingMonth, sampleBudgets, sampleTransactions, type PreviewBudget } from '../../preview/previewData';
import { toPaise } from '../../utils/money';

const spend = (date: string, amount: string, category = 'food'): Transaction => ({ id: date + amount, date, category, amount, note: '', type: 'expense' });
const budget = (part: Partial<PreviewBudget>): PreviewBudget => ({ id: 'b', category: 'food', amount: '100.00', period: 'monthly', start_date: '2026-01-01', end_date: null, ...part });
const only = (rule: PreviewBudget, txns: Transaction[], month = '2026-12', today = '2026-12-16') => previewConfig([rule], txns, month, today).budgetItems![0];

describe('budget periods, as the API counts them', () => {
  const txns = [spend('2026-12-13', '1.00'), spend('2026-12-14', '2.10'), spend('2026-12-20', '4.20'), spend('2026-12-21', '8.00'), spend('2026-03-05', '16.00'), spend('2026-12-16', '32.00', 'rent')];
  it.each([
    ['monthly', {}, '15.30', '2026-12-01', '2026-12-31'],
    ['weekly, Monday to Sunday', { period: 'weekly' }, '6.30', '2026-12-14', '2026-12-20'],
    ['yearly', { period: 'yearly' }, '31.30', '2026-01-01', '2026-12-31'],
    ['custom', { period: 'custom', start_date: '2026-12-14', end_date: '2026-12-21' }, '14.30', '2026-12-14', '2026-12-21'],
    ['cut to its own dates', { start_date: '2026-12-14', end_date: '2026-12-20' }, '6.30', '2026-12-14', '2026-12-20'],
  ] as const)('%s', (_, part, spent, start, end) => {
    expect(only(budget(part), txns)).toMatchObject({ active: true, spent, period_start: start, period_end: end });
  });
  it('is inactive before it starts and after it ends', () => {
    expect(only(budget({ start_date: '2027-01-01' }), txns)).toMatchObject({ active: false, spent: '0.00', remaining: '100.00', period_start: null });
    expect(only(budget({ end_date: '2026-11-30' }), txns)).toMatchObject({ active: false });
  });
  it('says how much is dated after today, also in another month (QA-02)', () => {
    const later = [spend('2026-12-28', '1.00'), spend('2026-12-29', '200.00'), spend('2027-01-02', '12000.00')];
    expect(only(budget({ period: 'weekly' }), later, '2026-12', '2026-12-29')).toMatchObject({ spent: '12201.00', spent_after_today: '12000.00' });
    expect(only(budget({}), later, '2026-12', '2026-12-29')).toMatchObject({ spent: '201.00', spent_after_today: '0.00' });
  });
  it('counts spending outside budgets once, and names budgets that share a category (BUG-051)', () => {
    const { summary } = previewConfig([budget({ id: 'a' }), budget({ id: 'b', start_date: '2026-12-01' })], txns, '2026-12', '2026-12-16');
    expect(summary).toMatchObject({ expenses: '47.30', monthly_budget_spent: '15.30', left_to_spend: '184.70', spent_outside_budgets: '32.00', overlapping_budget_ids: ['a', 'b'] });
  });
});

describe('sample data', () => {
  it.each(['2026-12-29', '2027-01-01', '2027-02-28', '2028-02-29', '2027-03-31'])('is complete and plausible on %s', (today) => {
    const txns = sampleTransactions(today);
    expect(new Set(txns.map(({ id }) => id)).size).toBe(txns.length);
    for (const txn of txns) {
      expect(txn.date <= today && new Date(`${txn.date}T00:00:00Z`).toISOString().startsWith(txn.date), txn.date).toBe(true);
      expect(toPaise(txn.amount)).toBeGreaterThan(0);
    }
    const { summary, budgetItems } = previewConfig(sampleBudgets(today), txns, openingMonth(today), today);
    expect(toPaise(summary!.income)).toBeGreaterThan(0);
    expect(budgetItems!.every(({ active, spent }) => active && toPaise(spent) > 0)).toBe(true);
    expect(summary!.overlapping_budget_ids).toEqual([]);
  });
});
