import type { Budget, Transaction } from '../types/transaction';
import { daysInMonth, monthName, shiftMonthKey } from './date';
import { ratio, sumPaise, toPaise, type Paise } from './money';
import type { FormatMoney } from './moneyFormat';

/** Facts about one viewed month, from exact paise. No estimates and no advice. */

const isExpense = (txn: Transaction) => txn.type.toLowerCase() === 'expense';
const dayOf = (txn: Transaction) => Number(txn.date.slice(8, 10));

export type CategorySpend = {
  category: string; amount: Paise; share: number; count: number;
  /** The part dated within daysCounted, for a like-for-like comparison. */
  soFar: Paise;
};
export type DaySpend = { day: number; amount: Paise };
export type MonthInsights = {
  spent: Paise;
  earned: Paise;
  /** Income minus expenses; negative when more was spent. */
  kept: Paise;
  /** Days counted for the average: up to today in the current month, all days in a past one, 0 in a future one. */
  daysCounted: number;
  /** Spending dated within daysCounted. Entries dated later this month are left out of the average and comparison. */
  spentSoFar: Paise;
  averagePerDay: Paise;
  categories: CategorySpend[];
  days: DaySpend[];
  highestDay: DaySpend | null;
  largest: Transaction[];
  entryCount: number;
};

function spendByCategory(expenses: Transaction[]): Map<string, { amount: Paise; count: number }> {
  const totals = new Map<string, { amount: Paise; count: number }>();
  for (const txn of expenses) {
    const total = totals.get(txn.category) ?? { amount: 0, count: 0 };
    totals.set(txn.category, { amount: total.amount + toPaise(txn.amount), count: total.count + 1 });
  }
  return totals;
}

/** Largest first; of equal amounts, the latest. */
export function byAmount(txns: Transaction[]): Transaction[] {
  return [...txns].sort((a, b) => toPaise(b.amount) - toPaise(a.amount) || b.date.localeCompare(a.date));
}

export function incomeByCategory(txns: Transaction[]) {
  return [...spendByCategory(txns.filter((txn) => txn.type.toLowerCase() === 'income'))]
    .map(([category, total]) => ({ category, ...total }))
    .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category));
}

/** Share of the budget that is spent; above 1 when it is over. */
export const budgetUse = (budget: Budget) => ratio(toPaise(budget.spent), toPaise(budget.amount));

/** At least 80% used, most used first. */
export function budgetsAtRisk(active: Budget[]): Budget[] {
  return active.filter((budget) => budgetUse(budget) >= 0.8).sort((a, b) => budgetUse(b) - budgetUse(a));
}

export function monthInsights(txns: Transaction[], monthKey: string, today: string): MonthInsights {
  const inMonth = txns.filter((txn) => txn.date.startsWith(monthKey));
  const expenses = inMonth.filter(isExpense);
  const spent = sumPaise(expenses.map((txn) => txn.amount));
  const earned = sumPaise(inMonth.filter((txn) => txn.type.toLowerCase() === 'income').map((txn) => txn.amount));
  const thisMonth = today.slice(0, 7);
  const allDays = daysInMonth(monthKey);
  const daysCounted = monthKey < thisMonth ? allDays : monthKey === thisMonth ? Number(today.slice(8, 10)) : 0;

  const days: DaySpend[] = Array.from({ length: allDays }, (_, index) => ({ day: index + 1, amount: 0 }));
  for (const txn of expenses) days[dayOf(txn) - 1].amount += toPaise(txn.amount);
  const spentSoFar = days.slice(0, daysCounted).reduce((total, day) => total + day.amount, 0);
  const highest = days.reduce((best, day) => (day.amount > best.amount ? day : best), days[0]);

  const soFar = spendByCategory(expenses.filter((txn) => dayOf(txn) <= daysCounted));

  return {
    spent,
    earned,
    kept: earned - spent,
    daysCounted,
    spentSoFar,
    averagePerDay: daysCounted > 0 ? Math.round(spentSoFar / daysCounted) : 0,
    categories: [...spendByCategory(expenses)]
      .map(([category, { amount, count }]) => ({
        category, amount, count, share: ratio(amount, spent), soFar: soFar.get(category)?.amount ?? 0,
      }))
      .sort((a, b) => b.amount - a.amount || a.category.localeCompare(b.category)),
    days,
    highestDay: highest.amount > 0 ? highest : null,
    largest: byAmount(expenses)
      .slice(0, 5),
    entryCount: inMonth.length,
  };
}

export type Comparison = { spent: Paise; categories: Map<string, Paise>; label: string };

/** The previous month up to the same day, so a part-finished month is compared fairly. */
export function previousComparison(previous: Transaction[], monthKey: string, today: string): Comparison {
  const previousKey = shiftMonthKey(monthKey, -1);
  const partial = monthKey === today.slice(0, 7);
  const lastDay = partial ? Math.min(Number(today.slice(8, 10)), daysInMonth(previousKey)) : daysInMonth(previousKey);
  const expenses = previous.filter((txn) => isExpense(txn) && txn.date.startsWith(previousKey) && dayOf(txn) <= lastDay);
  return {
    spent: sumPaise(expenses.map((txn) => txn.amount)),
    categories: new Map([...spendByCategory(expenses)].map(([category, { amount }]) => [category, amount])),
    label: partial && lastDay < daysInMonth(previousKey)
      ? `1-${lastDay} ${monthName(previousKey, 'short')}` : monthName(previousKey),
  };
}

/** Categories that differ from the previous month, the largest difference first. Includes ones no longer used. */
export function categoryChanges(month: MonthInsights, comparison: Comparison) {
  const now = new Map(month.categories.map(({ category, soFar }) => [category, soFar]));
  return [...new Set([...now.keys(), ...comparison.categories.keys()])]
    .map((category) => {
      const current = now.get(category) ?? 0;
      const before = comparison.categories.get(category) ?? 0;
      return { category, now: current, before, change: current - before };
    })
    .filter(({ change }) => change !== 0)
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.category.localeCompare(b.category));
}

export type Note = { tone: 'bad' | 'warn' | 'good' | 'info'; text: string };

/** Short factual statements, most useful first. */
export function monthNotes(
  month: MonthInsights, budgets: Budget[], comparison: Comparison | null, monthKey: string, money: FormatMoney,
): Note[] {
  const notes: Note[] = [];
  const active = budgets.filter((budget) => budget.active !== false);
  const over = active.filter((budget) => toPaise(budget.remaining) < 0);
  for (const budget of [...over].sort((a, b) => toPaise(a.remaining) - toPaise(b.remaining)).slice(0, 2)) {
    notes.push({ tone: 'bad', text: `${budget.category} is ${money(-toPaise(budget.remaining))} over its ${budget.period} budget.` });
  }
  const nearly = active.filter((budget) => toPaise(budget.remaining) >= 0 && budgetUse(budget) >= 0.8);
  if (nearly.length > 0) {
    notes.push({ tone: 'warn', text: `${nearly.map((budget) => budget.category).join(', ')}: 80% or more of the budget is used.` });
  }
  if (comparison && comparison.spent > 0 && month.spentSoFar !== comparison.spent) {
    const difference = month.spentSoFar - comparison.spent;
    notes.push({
      tone: difference > 0 ? 'warn' : 'good',
      text: `You spent ${money(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than in ${comparison.label}.`,
    });
    const rises = month.categories
      .map(({ category, soFar }) => ({ category, rise: soFar - (comparison.categories.get(category) ?? 0) }))
      .sort((a, b) => b.rise - a.rise);
    if (rises[0]?.rise > 0) {
      notes.push({ tone: 'info', text: `${rises[0].category} rose the most: ${money(rises[0].rise)} more than in ${comparison.label}.` });
    }
  }
  const top = month.categories[0];
  if (top && top.share >= 0.3 && month.categories.length > 1) {
    notes.push({ tone: 'info', text: `${top.category} is ${Math.round(top.share * 100)}% of your spending.` });
  }
  if (month.earned > 0) {
    notes.push(month.kept >= 0
      ? { tone: 'good', text: `You kept ${money(month.kept)} of your income, ${Math.round(ratio(month.kept, month.earned) * 100)}%.` }
      : { tone: 'bad', text: `You spent ${money(-month.kept)} more than you earned.` });
  }
  if (month.highestDay) {
    notes.push({ tone: 'info', text: `Your highest day was ${month.highestDay.day} ${monthName(monthKey, 'short')}: ${money(month.highestDay.amount)}.` });
  }
  return notes.slice(0, 6);
}
