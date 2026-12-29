import type { Budget, Transaction } from '../types/transaction';
import { daysInMonth } from './date';
import { ratio, sumPaise, toPaise, type Paise } from './money';

/**
 * How far a budget period has run, and what that says about the spending.
 *
 * Rule: spending up to today / share of days passed (today counts), plus what is
 * already entered for later days = projected spending. Only budgeted spending counts.
 * Over budget: more is spent than budgeted. Over pace: the projection is above
 * the budget. Otherwise within pace. The first days say too little to judge pace.
 */
export type Elapsed = {
  phase: 'not-started' | 'running' | 'finished';
  /** Share of the days passed, 0 to 1. */
  share: number;
  daysLeft: number;
  unit: 'week' | 'month' | 'year' | 'budget period';
  /** The first days of a long period: one purchase would distort any estimate. */
  early?: true;
};
export type PaceStatus = 'over-budget' | 'over-pace' | 'on-pace';
export type Pace = { status: PaceStatus; projected: Paise; elapsed: Elapsed; label: string; /** Part of the spending dated after today. */ later: Paise };

const EARLY_DAYS = 3;
const LONG_PERIOD = 28;
const OPEN_ENDED = '9999'; // the API's end year for a budget without an end date

/** Whole days between two YYYY-MM-DD dates, unaffected by clock changes. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function elapsedBetween(start: string, end: string, unit: Elapsed['unit'], today: string): Elapsed {
  const days = daysBetween(start, end) + 1;
  if (today < start) return { phase: 'not-started', share: 0, daysLeft: days, unit };
  if (today > end) return { phase: 'finished', share: 1, daysLeft: 0, unit };
  const passed = daysBetween(start, today) + 1;
  const early = days >= LONG_PERIOD && passed <= EARLY_DAYS;
  return { phase: 'running', share: passed / days, daysLeft: days - passed, unit, ...(early && { early }) };
}

export function monthElapsed(monthKey: string, today: string): Elapsed {
  return elapsedBetween(`${monthKey}-01`, `${monthKey}-${daysInMonth(monthKey)}`, 'month', today);
}

/**
 * Monthly budgets use the whole calendar month, like Overview. The others use
 * the dates the API counted. Null when there is nothing to measure against.
 */
export function budgetElapsed(budget: Budget, today: string): Elapsed | null {
  const start = budget.period_start?.slice(0, 10);
  const end = budget.period_end?.slice(0, 10);
  if (budget.active === false || !start || !end || end.startsWith(OPEN_ENDED)) return null;
  if (budget.period === 'monthly') return monthElapsed(start.slice(0, 7), today);
  const whole = (budget.period === 'weekly' && daysBetween(start, end) === 6)
    || (budget.period === 'yearly' && start.endsWith('-01-01') && end.endsWith('-12-31'));
  const unit = !whole ? 'budget period' : budget.period === 'weekly' ? 'week' : 'year';
  return elapsedBetween(start, end, unit, today);
}

function covers(budget: Budget, txn: Transaction): boolean {
  const start = budget.period_start?.slice(0, 10);
  const end = budget.period_end?.slice(0, 10);
  const date = txn.date.slice(0, 10);
  return budget.active !== false && Boolean(start && end) && txn.type.toLowerCase() === 'expense'
    && txn.category.toLowerCase() === budget.category.toLowerCase() && date >= start! && date <= end!;
}

/** Budgeted spending dated after today, such as rent entered in advance. */
export function laterSpend(budget: Budget, txns: Transaction[], today: string): Paise {
  return sumPaise(txns.filter((txn) => txn.date.slice(0, 10) > today && covers(budget, txn)).map((txn) => txn.amount));
}

/** Expenses that none of these budgets covers. */
export function outsideSpend(budgets: Budget[], txns: Transaction[]): Paise {
  return sumPaise(txns.filter((txn) => txn.type.toLowerCase() === 'expense' && !budgets.some((budget) => covers(budget, txn))).map((txn) => txn.amount));
}

export function paceOf(spent: Paise, total: Paise, elapsed: Elapsed, later: Paise = 0): Pace {
  const projected = elapsed.share > 0 ? Math.round((spent - later) / elapsed.share) + later : spent;
  const status = spent > total ? 'over-budget' : projected > total ? 'over-pace' : 'on-pace';
  const label = status === 'over-budget' ? 'Over budget'
    : elapsed.phase === 'not-started' ? 'Not started'
      : elapsed.phase === 'finished' ? 'Within budget'
        : elapsed.early ? 'Too early to tell'
          : status === 'over-pace' ? 'Over budget pace' : 'Within budget pace';
  return { status, projected, elapsed, label, later };
}

/** The projection as shown: whole rupees, never rounded down to the budget when it is above it. */
export function shownProjection({ status, projected }: Pace): Paise {
  return status === 'over-pace' ? Math.ceil(projected / 100) * 100 : projected;
}

export function budgetPace(budget: Budget, today: string, txns: Transaction[] = []): Pace | null {
  const elapsed = budgetElapsed(budget, today);
  const spent = toPaise(budget.spent);
  const total = toPaise(budget.amount);
  return elapsed && total > 0 && Number.isFinite(spent) ? paceOf(spent, total, elapsed, laterSpend(budget, txns, today)) : null;
}

/** Rounded, but never "0%" for something or "100%" for not quite everything. */
function percent(share: number): string {
  if (share > 0 && share < 0.005) return 'less than 1%';
  if (share < 1 && share >= 0.995) return 'more than 99%';
  return `${Math.round(share * 100)}%`;
}

/** Plain sentences. `name` reads like "your food budget". */
export function explainPace(pace: Pace, spent: Paise, total: Paise, name: string, money: (amount: Paise) => string): string {
  const later = pace.elapsed.phase === 'running' && pace.later > 0 ? ` This includes ${money(pace.later)} dated after today.` : '';
  return explain(pace, spent, total, name, money) + later;
}

function explain(pace: Pace, spent: Paise, total: Paise, name: string, money: (amount: Paise) => string): string {
  const { phase, share, daysLeft, unit } = pace.elapsed;
  const used = percent(ratio(spent, total));
  const passed = percent(share);

  if (pace.status === 'over-budget') {
    const left = phase === 'running' && daysLeft > 0 ? `, with ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} left in the ${unit}` : '';
    return `You've spent ${money(spent - total)} more than ${name}${left}.`;
  }
  if (phase === 'not-started') {
    return `The ${unit} hasn't started yet.${spent > 0 ? ` You've already used ${used} of ${name}.` : ''}`;
  }
  if (phase === 'finished') {
    return `The ${unit} has finished. You used ${spent === total ? 'all' : spent === 0 ? 'none' : used} of ${name}.`;
  }
  if (spent === 0) return `You haven't used any of ${name} yet. ${passed} of the ${unit} has passed.`;
  if (spent === total) return `You've used all of ${name}, and ${passed} of the ${unit} has passed. Any more spending will go over it.`;
  if (pace.elapsed.early) {
    return `You've used ${used} of ${name}. It is too early in the ${unit} to say where you will end up.`;
  }
  if (pace.status === 'on-pace') {
    return `You've used ${used} of ${name}, and ${passed} of the ${unit} has passed. ${share < 1 ? 'At this rate you would stay within budget.' : 'You are within budget.'}`;
  }
  const estimate = money(shownProjection(pace));
  return `You've used ${used} of ${name}, ${used === passed ? 'and' : 'but only'} ${passed} of the ${unit} has passed. `
    + `You're spending ${used === passed ? 'slightly ' : ''}faster than planned. At this rate you would spend about ${estimate}.`;
}
