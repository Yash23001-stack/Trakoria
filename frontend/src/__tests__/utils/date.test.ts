import { afterEach, describe, expect, it, vi } from 'vitest';
import { budgetStart, currentMonthKey, dayLabel, monthDateFromKey, monthKeysAround, todayISO } from '../../utils/date';

afterEach(() => {
  vi.useRealTimers();
});

describe('date utilities', () => {
  it('todayISO uses the local calendar date, not UTC', () => {
    // 00:30 local on 19 Dec: in a UTC+ zone toISOString() would still say 18 Dec.
    const lateNight = new Date(2026, 11, 19, 0, 30, 0);
    expect(todayISO(lateNight)).toBe('2026-12-19');
    expect(todayISO(new Date(2026, 0, 1, 23, 59, 59))).toBe('2026-01-01');
  });

  it('dayLabel reads dates and leaves anything else alone', () => {
    expect(dayLabel('2026-10-01')).toBe('1 Oct 2026');
    expect(dayLabel('2026-10-31T00:00:00.000Z')).toBe('31 Oct 2026');
    expect(dayLabel('12026-10-01')).toBe('12026-10-01');
    expect(dayLabel('')).toBe('');
  });

  it('defaults to the current clock', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 1, 3, 9, 0, 0));
    expect(todayISO()).toBe('2026-02-03');
    expect(currentMonthKey()).toBe('2026-02');
  });

  it('month keys are 1-based YYYY-MM and round-trip to Date month indexes', () => {
    expect(currentMonthKey(new Date(2026, 11, 31))).toBe('2026-12');
    expect(currentMonthKey(new Date(2026, 0, 1))).toBe('2026-01');
    expect(monthDateFromKey('2026-12')).toEqual({ year: 2026, month: 11 });
    expect(monthDateFromKey('2026-01')).toEqual({ year: 2026, month: 0 });
  });

  it.each(['2026-13', '2026-00', '2026-1', '26-01', ''])('rejects invalid month key %j', (key) => {
    expect(() => monthDateFromKey(key)).toThrow(RangeError);
  });

  it('offers the previous, current and next year in the month picker', () => {
    const keys = monthKeysAround(new Date(2028, 5, 1));
    expect(keys[0]).toBe('2027-01');
    expect(keys.at(-1)).toBe('2029-12');
    expect(keys).toHaveLength(36);
    expect(keys).toContain('2028-06');
  });

  it.each([
    ['monthly', new Date(2026, 11, 25), '2026-12-01'], ['yearly', new Date(2026, 11, 25), '2026-01-01'],
    ['custom', new Date(2026, 11, 25), '2026-12-25'], ['weekly', new Date(2026, 11, 25), '2026-12-21'],
    ['weekly', new Date(2026, 11, 27), '2026-12-21'], ['weekly', new Date(2027, 0, 1), '2026-12-28'],
  ] as const)('starts a %s budget at the beginning of its period', (period, day, expected) => {
    expect(budgetStart(period, day)).toBe(expected);
  });
});
