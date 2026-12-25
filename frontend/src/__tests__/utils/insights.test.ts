import { describe, expect, it } from 'vitest';
import type { Budget, Transaction } from '../../types/transaction';
import { shiftMonthKey, daysInMonth } from '../../utils/date';
import { monthInsights, monthNotes, previousComparison } from '../../utils/insights';
import { formatPaise } from '../../utils/money';

let next = 0;
const txn = (date: string, amount: string, category = 'food', type = 'expense'): Transaction => (
  { id: `t${next += 1}`, date, amount, category, note: '', type });
const money = (paise: number) => formatPaise(paise);
const budget = (category: string, amount: string, spent: string, remaining: string, extra: Partial<Budget> = {}): Budget => (
  { id: category, category, amount, spent, remaining, period: 'monthly', start_date: '2026-12-01', ...extra });

describe('monthInsights', () => {
  const december = [
    txn('2026-12-01', '0.10'), txn('2026-12-01', '0.20'), txn('2026-12-05', '100.00', 'rent'),
    txn('2026-12-30', '50.00', 'rent'), txn('2026-12-02', '400.00', 'salary', 'income'), txn('2026-11-30', '999.00'),
  ];

  it('adds exactly, ignores other months, and keeps income out of spending', () => {
    const month = monthInsights(december, '2026-12', '2026-12-10');
    expect(month).toMatchObject({ spent: 15030, earned: 40000, kept: 24970, entryCount: 5 });
    expect(month.categories.map((item) => [item.category, item.amount, item.count])).toEqual([['rent', 15000, 2], ['food', 30, 2]]);
    expect(month.categories.reduce((total, item) => total + item.amount, 0)).toBe(month.spent);
    expect(month.days.reduce((total, day) => total + day.amount, 0)).toBe(month.spent);
    expect(month.highestDay).toEqual({ day: 5, amount: 10000 });
  });

  it('averages only the days so far, leaving out entries dated later', () => {
    expect(monthInsights(december, '2026-12', '2026-12-10')).toMatchObject({ daysCounted: 10, spentSoFar: 10030, averagePerDay: 1003 });
    expect(monthInsights(december, '2026-12', '2027-01-03')).toMatchObject({ daysCounted: 31, spentSoFar: 15030 });
    expect(monthInsights(december, '2026-12', '2026-11-20')).toMatchObject({ daysCounted: 0, averagePerDay: 0 });
  });

  it('handles an empty month and a leap February', () => {
    expect(monthInsights([], '2028-02', '2028-02-29')).toMatchObject({ spent: 0, highestDay: null, categories: [], largest: [] });
    expect(monthInsights([], '2028-02', '2028-02-29').days).toHaveLength(29);
  });

  it('lists the five largest expenses, largest first', () => {
    const many = ['1', '7', '3', '9', '5', '2'].map((amount) => txn('2026-12-01', `${amount}.00`));
    expect(monthInsights(many, '2026-12', '2026-12-10').largest.map((item) => item.amount)).toEqual(['9.00', '7.00', '5.00', '3.00', '2.00']);
  });
});

describe('previousComparison', () => {
  const november = [txn('2026-11-10', '10.00'), txn('2026-11-11', '20.00', 'rent'), txn('2026-11-30', '40.00'), txn('2026-11-02', '99.00', 'salary', 'income')];

  it('compares a part-finished month with the same days only', () => {
    const comparison = previousComparison(november, '2026-12', '2026-12-10');
    expect(comparison).toMatchObject({ spent: 1000, label: '1-10 Nov' });
    expect([...comparison.categories]).toEqual([['food', 1000]]);
  });

  it('compares a finished month, or the last days of a longer one, with the whole month', () => {
    expect(previousComparison(november, '2026-12', '2027-01-05')).toMatchObject({ spent: 7000, label: 'November' });
    expect(previousComparison(november, '2026-12', '2026-12-31')).toMatchObject({ spent: 7000, label: 'November' });
  });
});

describe('monthNotes', () => {
  const month = monthInsights([
    txn('2026-12-02', '80.00', 'rent'), txn('2026-12-03', '20.00'), txn('2026-12-01', '50.00', 'salary', 'income'),
    txn('2026-12-28', '500.00', 'travel'),
  ], '2026-12', '2026-12-10');
  const comparison = previousComparison([txn('2026-11-02', '30.00', 'rent')], '2026-12', '2026-12-10');
  const texts = (budgets: Budget[] = [], compared: typeof comparison | null = comparison) => (
    monthNotes(month, budgets, compared, '2026-12', money).map((note) => note.text));

  it('reports budgets over and nearly used, and ignores inactive ones', () => {
    const notes = texts([budget('rent', '70', '80', '-10'), budget('food', '25', '20', '5'), budget('travel', '1', '9', '-8', { active: false })]);
    expect(notes[0]).toBe('rent is ₹10 over its monthly budget.');
    expect(notes[1]).toBe('food: 80% or more of the budget is used.');
    expect(notes.join()).not.toMatch(/travel is ₹8 over/);
  });

  it('compares like with like: an entry dated later is not called a rise', () => {
    expect(texts()).toContain('You spent ₹70 more than in 1-10 Nov.');
    expect(texts()).toContain('rent rose the most: ₹50 more than in 1-10 Nov.');
  });

  it('says nothing about last month when it is unknown or empty', () => {
    expect(texts([], null).join()).not.toMatch(/Nov/);
    expect(texts([], previousComparison([], '2026-12', '2026-12-10')).join()).not.toMatch(/Nov/);
  });

  it('states overspending against income plainly', () => {
    expect(texts()).toContain('You spent ₹550 more than you earned.');
  });
});

it('moves between months across a year end', () => {
  expect(shiftMonthKey('2026-01', -1)).toBe('2025-12');
  expect(shiftMonthKey('2026-12', 1)).toBe('2027-01');
  expect(daysInMonth('2026-11')).toBe(30);
});
