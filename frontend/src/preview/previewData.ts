import type { BudgetInput, Transaction, TransactionType } from '../types/transaction';
import { currentMonthKey, daysInMonth, shiftMonthKey } from '../utils/date';

/**
 * Invented entries for the preview. Nothing here comes from an account or a database.
 * Dates follow the visitor's calendar, so the sample always looks like the current month.
 */
type Sample = [day: number, category: string, rupees: number, note: string, type?: TransactionType];

/** The same every month, except that the marked amounts vary a little. */
const EVERY_MONTH: readonly Sample[] = [
  [1, 'salary', 60_000, 'Monthly salary', 'income'],
  [2, 'rent', 18_000, 'Flat rent'],
  [3, 'food', 1_240, 'Groceries'],
  [4, 'petrol', 1_100, 'Fuel'],
  [5, 'bills', 1_499, 'Internet and mobile'],
  [6, 'food', 460, 'Lunch with colleagues'],
  [7, 'entertainment', 649, 'Streaming'],
  [8, 'food', 1_385, 'Groceries'],
  [9, 'travel', 780, 'Metro card'],
  [10, 'drink', 220, 'Coffee'],
  [11, 'health', 540, 'Pharmacy'],
  [12, 'shopping', 1_899, 'Running shoes'],
  [13, 'food', 890, 'Dinner out'],
  [14, 'petrol', 950, 'Fuel'],
  [16, 'bills', 1_820, 'Electricity'],
  [17, 'entertainment', 700, 'Cinema'],
  [18, 'extra income', 8_500, 'Freelance work', 'income'],
  [19, 'food', 1_310, 'Groceries'],
  [21, 'shopping', 1_250, 'Birthday gift'],
  [23, 'food', 640, 'Takeaway'],
  [24, 'petrol', 1_000, 'Fuel'],
  [26, 'food', 1_190, 'Groceries'],
  [28, 'entertainment', 450, 'Concert ticket'],
];

/** One large purchase without a budget: cash flow turns negative while the budgets still have room. */
const THIS_MONTH: readonly Sample[] = [[6, 'other', 38_000, 'New laptop']];

const VARYING = new Set(['food', 'petrol', 'shopping', 'entertainment', 'travel', 'drink', 'health']);
/** Percent of the amounts above, for this month and each month before it. */
const PERCENT_BY_AGE = [100, 92, 109, 97, 88, 104] as const;

export function sampleTransactions(today: string): Transaction[] {
  const current = today.slice(0, 7);
  return PERCENT_BY_AGE.flatMap((percent, age) => {
    const month = shiftMonthKey(current, -age);
    return [...EVERY_MONTH, ...(age === 0 ? THIS_MONTH : [])]
      .map(([day, category, rupees, note, type = 'expense'], index): Transaction => ({
        id: `sample-${month}-${String(index).padStart(2, '0')}`,
        date: `${month}-${String(Math.min(day, daysInMonth(month))).padStart(2, '0')}`,
        category, note, type,
        amount: `${VARYING.has(category) ? Math.round((rupees * percent) / 100) : rupees}.00`,
      }))
      .filter((txn) => txn.date <= today);
  });
}

export type PreviewBudget = BudgetInput & { id: string };

export function sampleBudgets(today: string): PreviewBudget[] {
  const start = `${shiftMonthKey(today.slice(0, 7), 1 - PERCENT_BY_AGE.length)}-01`;
  return ([['food', 9_000], ['bills', 3_500], ['petrol', 3_500], ['shopping', 3_000], ['entertainment', 2_500]] as const)
    .map(([category, rupees]) => ({ id: `sample-${category}`, category, amount: `${rupees}.00`, period: 'monthly', start_date: start, end_date: null }));
}

/** The first days of a month say little, so the preview then opens on the month before. */
export function openingMonth(today: string): string {
  const current = currentMonthKey(new Date(`${today}T00:00:00`));
  return Number(today.slice(8, 10)) < 10 ? shiftMonthKey(current, -1) : current;
}
