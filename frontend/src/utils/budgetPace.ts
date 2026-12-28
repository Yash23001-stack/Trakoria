import type { Budget } from '../types/transaction';
import { daysInMonth } from './date';
import { ratio, toPaise, type Paise } from './money';

/**
 * How far a budget period has run, and what that says about the spending.
 *
 * Rule: spending so far / share of days passed (today counts) = projected spending.
 * Over budget: more is spent than budgeted. Over pace: the projection is above
 * the budget. Otherwise on pace.
 */
export type Elapsed = {
  phase: 'not-started' | 'running' | 'finished';
  /** Share of the days passed, 0 to 1. */
  share: number;
  daysLeft: number;
  unit: 'week' | 'month' | 'year' | 'budget period';
};
export type PaceStatus = 'over-budget' | 'over-pace' | 'on-pace';
export type Pace = { status: PaceStatus; projected: Paise; elapsed: Elapsed; label: string };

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
  return { phase: 'running', share: passed / days, daysLeft: days - passed, unit };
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

export function paceOf(spent: Paise, total: Paise, elapsed: Elapsed): Pace {
  const projected = elapsed.share > 0 ? Math.round(spent / elapsed.share) : spent;
  const status = spent > total ? 'over-budget' : projected > total ? 'over-pace' : 'on-pace';
  const label = status === 'over-budget' ? 'Over budget'
    : elapsed.phase === 'not-started' ? 'Not started'
      : elapsed.phase === 'finished' ? 'Within budget'
        : status === 'over-pace' ? 'Over pace' : 'On pace';
  return { status, projected, elapsed, label };
}

export function budgetPace(budget: Budget, today: string): Pace | null {
  const elapsed = budgetElapsed(budget, today);
  const spent = toPaise(budget.spent);
  const total = toPaise(budget.amount);
  return elapsed && total > 0 && Number.isFinite(spent) ? paceOf(spent, total, elapsed) : null;
}

/** Rounded, but never "0%" for something or "100%" for not quite everything. */
function percent(share: number): string {
  if (share > 0 && share < 0.005) return 'less than 1%';
  if (share < 1 && share >= 0.995) return 'more than 99%';
  return `${Math.round(share * 100)}%`;
}

/** One or two plain sentences. `name` reads like "your food budget". */
export function explainPace(pace: Pace, spent: Paise, total: Paise, name: string, money: (amount: Paise) => string): string {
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
  if (pace.status === 'on-pace') {
    return `You've used ${used} of ${name}, and ${passed} of the ${unit} has passed. You're spending within your plan.`;
  }
  const estimate = money(Math.ceil(pace.projected / 100) * 100);
  return `You've used ${used} of ${name}, ${used === passed ? 'and' : 'but only'} ${passed} of the ${unit} has passed. `
    + `You're spending ${used === passed ? 'slightly ' : ''}faster than planned. At this rate you would spend about ${estimate}.`;
}
