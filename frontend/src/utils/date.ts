function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Local calendar date as YYYY-MM-DD (not UTC: in IST, UTC is still "yesterday" until 05:30). */
export function todayISO(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** First day of the period around a date, so a new budget counts what was already spent in it. */
export function budgetStart(period: 'weekly' | 'monthly' | 'yearly' | 'custom', now: Date = new Date()): string {
  const [year, month, day] = [now.getFullYear(), now.getMonth(), now.getDate()];
  if (period === 'weekly') return todayISO(new Date(year, month, day - ((now.getDay() + 6) % 7)));
  if (period === 'monthly') return todayISO(new Date(year, month, 1));
  if (period === 'yearly') return todayISO(new Date(year, 0, 1));
  return todayISO(now);
}

/** Local calendar month as YYYY-MM (1-based month), the same format the API uses. */
export function currentMonthKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
}

/**
 * Parse a YYYY-MM key. The returned month is a 0-based index, ready for the
 * JavaScript Date constructor and getMonth() comparisons.
 */
export function monthDateFromKey(monthKey: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match || Number(match[2]) < 1 || Number(match[2]) > 12) {
    throw new RangeError(`Invalid month key: ${monthKey}`);
  }
  return { year: Number(match[1]), month: Number(match[2]) - 1 };
}

/** YYYY-MM keys for the previous, current and next calendar year. */
export function monthKeysAround(now: Date = new Date()): string[] {
  const year = now.getFullYear();
  return [year - 1, year, year + 1].flatMap((y) => Array.from({ length: 12 }, (_, m) => `${y}-${pad2(m + 1)}`));
}

/** The YYYY-MM key a number of months away, e.g. ("2026-01", -1) -> "2025-12". */
export function shiftMonthKey(monthKey: string, months: number): string {
  const { year, month } = monthDateFromKey(monthKey);
  return currentMonthKey(new Date(year, month + months, 1));
}

export function daysInMonth(monthKey: string): number {
  const { year, month } = monthDateFromKey(monthKey);
  return new Date(year, month + 1, 0).getDate();
}

/** "December" or, with short, "Dec". */
export function monthName(monthKey: string, style: 'long' | 'short' = 'long'): string {
  const { year, month } = monthDateFromKey(monthKey);
  return new Date(year, month, 1).toLocaleString('en-IN', { month: style });
}

/** "1 Oct 2026" for a YYYY-MM-DD date; anything else is shown as it is, e.g. a year still being typed. */
export function dayLabel(date: string): string {
  if (!/^\d{4}-(0[1-9]|1[0-2])-\d{2}(T|$)/.test(date)) return date;
  return `${Number(date.slice(8, 10))} ${monthName(date.slice(0, 7), 'short')} ${date.slice(0, 4)}`;
}

/** "Mon, 28 Dec" for a YYYY-MM-DD date; for lists where the month and year are already chosen. */
export function weekdayLabel(date: string): string {
  const [year, month, day] = date.split('-').map(Number);
  const weekday = new Date(year, month - 1, day).toLocaleString('en-IN', { weekday: 'short' });
  return `${weekday}, ${day} ${monthName(date.slice(0, 7), 'short')}`;
}
