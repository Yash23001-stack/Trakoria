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
 * Days are those of the budget's own period: a monthly budget that starts on the
 * 20th is judged from the 20th.
 */
export type Elapsed = {
  phase: 'not-started' | 'running' | 'finished';
  /** Share of the days passed, 0 to 1. */
  share: number;
  daysLeft: number;
  unit: 'week' | 'month' | 'year' | 'budget period';
  /** The first days of a long period: one purchase would distort any estimate. */
  early?: true;
  /** Several budgets that cover different days of the month. */
  mixed?: true;
};
export const UNIT_LABELS: Record<Elapsed['unit'], string> = { week: 'Week', month: 'Month', year: 'Year', 'budget period': 'Time' };
export type PaceStatus = 'over-budget' | 'over-pace' | 'on-pace';
export type Pace = { status: PaceStatus; projected: Paise; elapsed: Elapsed; label: string; /** Part of the spending dated after today. */ later: Paise };

const EARLY_DAYS = 3;
const LONG_PERIOD = 28;
const OPEN_ENDED = '9999'; // the API's end year for a budget without an end date

/** Whole days between two YYYY-MM-DD dates, unaffected by clock changes. */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** Inclusive first and last day. */
type Window = { start: string; end: string };

/** `windows` are in date order and do not touch each other. */
function elapsedIn(windows: Window[], unit: Elapsed['unit'], today: string, monthly = false): Elapsed {
  const days = windows.reduce((sum, { start, end }) => sum + daysBetween(start, end) + 1, 0);
  if (today < windows[0].start) return { phase: 'not-started', share: 0, daysLeft: days, unit };
  if (today > windows[windows.length - 1].end) return { phase: 'finished', share: 1, daysLeft: 0, unit };
  const passed = windows.reduce((sum, { start, end }) => sum + (today < start ? 0 : daysBetween(start, today < end ? today : end) + 1), 0);
  const early = (monthly || days >= LONG_PERIOD) && passed <= EARLY_DAYS && passed < days;
  return { phase: 'running', share: passed / days, daysLeft: days - passed, unit, ...(early && { early }) };
}

const wholeMonth = (monthKey: string): Window => ({ start: `${monthKey}-01`, end: `${monthKey}-${daysInMonth(monthKey)}` });
const isWholeMonth = ({ start, end }: Window) => end === wholeMonth(start.slice(0, 7)).end && start.endsWith('-01');

export function monthElapsed(monthKey: string, today: string): Elapsed {
  return elapsedIn([wholeMonth(monthKey)], 'month', today, true);
}

/** The days covered by at least one window, in date order. */
function joined(windows: Window[]): Window[] {
  const result: Window[] = [];
  for (const { start, end } of [...windows].sort((a, b) => a.start.localeCompare(b.start))) {
    const last = result[result.length - 1];
    if (last && daysBetween(last.end, start) <= 1) last.end = end > last.end ? end : last.end;
    else result.push({ start, end });
  }
  return result;
}

/** Measured over the dates the API counted. Null when there is nothing to measure against. */
export function budgetElapsed(budget: Budget, today: string): Elapsed | null {
  const start = budget.period_start?.slice(0, 10);
  const end = budget.period_end?.slice(0, 10);
  if (budget.active === false || !start || !end || end.startsWith(OPEN_ENDED)) return null;
  const window = { start, end };
  if (budget.period === 'monthly') return elapsedIn([window], isWholeMonth(window) ? 'month' : 'budget period', today, true);
  const whole = (budget.period === 'weekly' && daysBetween(start, end) === 6)
    || (budget.period === 'yearly' && start.endsWith('-01-01') && end.endsWith('-12-31'));
  const unit = !whole ? 'budget period' : budget.period === 'weekly' ? 'week' : 'year';
  return elapsedIn([window], unit, today);
}

/** Whether the expense counts towards the budget. */
export function coveredBy(budget: Budget, txn: Transaction): boolean {
  const start = budget.period_start?.slice(0, 10);
  const end = budget.period_end?.slice(0, 10);
  const date = txn.date.slice(0, 10);
  return budget.active !== false && Boolean(start && end) && txn.type.toLowerCase() === 'expense'
    && txn.category.toLowerCase() === budget.category.toLowerCase() && date >= start! && date <= end!;
}

/**
 * Budgeted spending dated after today, such as rent entered in advance. The API sends it,
 * because a week, year or custom period can reach beyond the entries of the month on screen.
 * An older API does not: then null, unless the month on screen holds the whole period.
 */
function laterSpend(budget: Budget, txns: Transaction[], today: string): Paise | null {
  if (budget.spent_after_today != null) return toPaise(budget.spent_after_today);
  const oneMonth = budget.period_start?.slice(0, 7) === budget.period_end?.slice(0, 7);
  if (budget.period !== 'monthly' && !(budget.period === 'weekly' && oneMonth)) return null;
  return sumPaise(txns.filter((txn) => txn.date.slice(0, 10) > today && coveredBy(budget, txn)).map((txn) => txn.amount));
}

/** Expenses that none of these budgets covers. */
export function outsideSpend(budgets: Budget[], txns: Transaction[]): Paise {
  return sumPaise(txns.filter((txn) => txn.type.toLowerCase() === 'expense' && !budgets.some((budget) => coveredBy(budget, txn))).map((txn) => txn.amount));
}

export function paceOf(spent: Paise, total: Paise, elapsed: Elapsed, later: Paise = 0): Pace {
  return judge(spent, total, elapsed, elapsed.share > 0 ? Math.round((spent - later) / elapsed.share) + later : spent, later);
}

function judge(spent: Paise, total: Paise, elapsed: Elapsed, projected: Paise, later: Paise): Pace {
  const status = spent > total ? 'over-budget' : projected > total ? 'over-pace' : 'on-pace';
  const label = status === 'over-budget' ? 'Over budget'
    : elapsed.phase === 'not-started' ? 'Not started'
      : elapsed.phase === 'finished' ? 'Within budget'
        : elapsed.early ? 'Too early to tell'
          : status === 'over-pace' ? 'Over budget pace' : 'Within budget pace';
  return { status, projected, elapsed, label, later };
}

/**
 * All active monthly budgets together, for Overview. Budgets that share a category are
 * one group: their limits add up, their days are joined and each expense counts once.
 * Every group is projected over its own days. `spentTotal` is the server's figure, if any.
 */
export function monthlyPace(budgets: Budget[], txns: Transaction[], monthKey: string, today: string, total: Paise, spentTotal?: Paise): { pace: Pace; spent: Paise } {
  const byCategory = new Map<string, Budget[]>();
  for (const budget of budgets) {
    const key = budget.category.toLowerCase();
    byCategory.set(key, [...(byCategory.get(key) ?? []), budget]);
  }
  const month = wholeMonth(monthKey);
  const groups = [...byCategory.values()].map((items) => {
    const windows = joined(items.map(({ period_start: start, period_end: end }) => (
      start?.startsWith(monthKey) && end ? { start: start.slice(0, 10), end: end.slice(0, 10) } : month)));
    const covered = items.length > 1 ? txns.filter((txn) => items.some((budget) => coveredBy(budget, txn))) : [];
    const spent = items.length > 1 ? sumPaise(covered.map((txn) => txn.amount)) : toPaise(items[0].spent);
    const later = items.length > 1 ? sumPaise(covered.filter((txn) => txn.date.slice(0, 10) > today).map((txn) => txn.amount)) : laterSpend(items[0], txns, today) ?? 0;
    return { windows, spent, later, elapsed: elapsedIn(windows, 'month', today, true) };
  });
  const spent = spentTotal ?? groups.reduce((sum, group) => sum + group.spent, 0);
  const later = groups.reduce((sum, group) => sum + group.later, 0);
  const elapsed = togetherElapsed(groups, monthKey, today);
  // What is still to come at the present rate. A group in its first days is not extended:
  // one purchase would distort the whole estimate.
  const toCome = groups.reduce((sum, { elapsed: own, ...group }) => (
    sum + (own.phase === 'running' && !own.early ? (group.spent - group.later) * (1 / own.share - 1) : 0)), 0);
  return { spent, pace: judge(spent, total, elapsed, Math.round(spent + toCome), later) };
}

/** The days to show for several groups: their common days, or the month when they differ. */
function togetherElapsed(groups: { windows: Window[]; elapsed: Elapsed }[], monthKey: string, today: string): Elapsed {
  const month = monthElapsed(monthKey, today);
  if (groups.length === 0) return month;
  const [{ windows }] = groups;
  if (groups.every((group) => JSON.stringify(group.windows) === JSON.stringify(windows))) {
    return elapsedIn(windows, windows.length === 1 && isWholeMonth(windows[0]) ? 'month' : 'budget period', today, true);
  }
  for (const phase of ['not-started', 'finished'] as const) {
    if (groups.every(({ elapsed }) => elapsed.phase === phase)) return { phase, share: phase === 'finished' ? 1 : 0, daysLeft: 0, unit: 'budget period' };
  }
  const running = groups.filter(({ elapsed }) => elapsed.phase === 'running');
  const early = running.length > 0 && running.every(({ elapsed }) => elapsed.early);
  return { phase: 'running', share: month.share, daysLeft: month.daysLeft, unit: 'month', mixed: true, ...(early && { early }) };
}

/** The projection as shown: whole rupees, never rounded down to the budget when it is above it. */
export function shownProjection({ status, projected }: Pace): Paise {
  return status === 'over-pace' ? Math.ceil(projected / 100) * 100 : projected;
}

export function budgetPace(budget: Budget, today: string, txns: Transaction[] = []): Pace | null {
  const elapsed = budgetElapsed(budget, today);
  const spent = toPaise(budget.spent);
  const total = toPaise(budget.amount);
  if (!elapsed || !(total > 0) || !Number.isFinite(spent)) return null;
  const later = laterSpend(budget, txns, today);
  // No estimate is better than one that repeats a future expense every day.
  if (later === null && elapsed.phase === 'running') return null;
  return paceOf(spent, total, elapsed, later ?? 0);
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
  if (pace.elapsed.mixed) return `You've used ${used} of ${name}. Some of them cover only part of the month. At this rate you would spend about ${estimate}.`;
  return `You've used ${used} of ${name}, ${used === passed ? 'and' : 'but only'} ${passed} of the ${unit} has passed. `
    + `You're spending ${used === passed ? 'slightly ' : ''}faster than planned. At this rate you would spend about ${estimate}.`;
}
