import type { AppConfig, Budget, Transaction } from '../types/transaction';
import { outsideSpend } from '../utils/budgetPace';
import { budgetStart, daysInMonth, todayISO } from '../utils/date';
import { paiseToCanonical, sumPaise, toPaise } from '../utils/money';
import type { PreviewBudget } from './previewData';

/**
 * What the API works out for a signed-in user, for the preview's sample entries only.
 * The rules are those of backend/accounting/budget_periods.py; if they change there, change them here.
 */
const localDate = (iso: string) => new Date(`${iso}T00:00:00`);
const isExpense = (txn: Transaction) => txn.type === 'expense';

/** Inclusive first and last day of the budget's period, cut to its own dates; null when it does not apply. */
function periodOf(budget: PreviewBudget, month: string, today: string): { start: string; end: string } | null {
  const lastDay = `${month}-${daysInMonth(month)}`;
  const reference = today.startsWith(month) ? today : lastDay;
  let start = `${month}-01`;
  let end = lastDay;
  if (budget.period === 'weekly') {
    start = budgetStart('weekly', localDate(reference));
    const monday = localDate(start);
    end = todayISO(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6));
  } else if (budget.period === 'yearly') {
    start = `${month.slice(0, 4)}-01-01`;
    end = `${month.slice(0, 4)}-12-31`;
  } else if (budget.period === 'custom') {
    start = budget.start_date;
    end = budget.end_date || '9999-12-30'; // the API's last day for a budget without an end
  }
  if (budget.start_date > start) start = budget.start_date;
  if (budget.end_date && budget.end_date < end) end = budget.end_date;
  return start <= end ? { start, end } : null;
}

function evaluate(budget: PreviewBudget, txns: Transaction[], month: string, today: string): Budget {
  const period = periodOf(budget, month, today);
  const counted = period ? txns.filter((txn) => isExpense(txn) && txn.category === budget.category && txn.date >= period.start && txn.date <= period.end) : [];
  const spent = sumPaise(counted.map((txn) => txn.amount));
  return {
    ...budget,
    spent: paiseToCanonical(spent),
    remaining: paiseToCanonical(toPaise(budget.amount) - spent),
    spent_after_today: paiseToCanonical(sumPaise(counted.filter((txn) => txn.date > today).map((txn) => txn.amount))),
    active: period !== null,
    period_start: period?.start ?? null,
    period_end: period?.end ?? null,
  };
}

export function previewConfig(budgets: PreviewBudget[], txns: Transaction[], month: string, today: string): AppConfig {
  const budgetItems = budgets.map((budget) => evaluate(budget, txns, month, today));
  const monthly = budgetItems.filter((budget) => budget.period === 'monthly' && budget.active);
  const inMonth = txns.filter((txn) => txn.date.startsWith(month));
  const total = sumPaise(monthly.map((budget) => budget.amount));
  const expenses = sumPaise(inMonth.filter(isExpense).map((txn) => txn.amount));
  const outside = outsideSpend(monthly, inMonth);
  const spent = expenses - outside; // each expense once, also when budgets share a category
  return {
    currency: '₹',
    month,
    monthlyBudget: paiseToCanonical(total),
    budgets: Object.fromEntries(monthly.map((budget) => [budget.category, budget.amount])),
    budgetItems,
    summary: {
      income: paiseToCanonical(sumPaise(inMonth.filter((txn) => txn.type === 'income').map((txn) => txn.amount))),
      expenses: paiseToCanonical(expenses),
      monthly_budget_total: paiseToCanonical(total),
      monthly_budget_spent: paiseToCanonical(spent),
      left_to_spend: paiseToCanonical(total - spent),
      spent_outside_budgets: paiseToCanonical(outside),
      overlapping_budget_ids: monthly.filter((budget) => monthly.some((other) => other !== budget && other.category === budget.category)).map(({ id }) => id),
    },
  };
}
