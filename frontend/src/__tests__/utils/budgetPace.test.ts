import { describe, expect, it } from 'vitest';
import type { Budget } from '../../types/transaction';
import { budgetElapsed, budgetPace, explainPace, monthElapsed, monthlyPace, paceOf } from '../../utils/budgetPace';
import { formatPaise, toPaise } from '../../utils/money';

const money = (amount: number) => formatPaise(amount);
const budget = (over: Partial<Budget> = {}): Budget => ({
  id: 'b', category: 'food', amount: '1000.00', period: 'monthly', start_date: '2026-10-01', end_date: null,
  spent: '0.00', remaining: '1000.00', active: true, period_start: '2026-10-01', period_end: '2026-10-31', ...over,
});
const say = (item: Budget, today: string) => {
  const pace = budgetPace(item, today)!;
  return [pace.label, explainPace(pace, toPaise(item.spent), toPaise(item.amount), 'your food budget', money)];
};

describe('pace', () => {
  // The rule as Overview had it before it moved here. It must not drift.
  it('matches the original month rule for every day and many amounts', () => {
    const total = 100_000;
    for (let day = 1; day <= 31; day += 1) {
      const elapsed = monthElapsed('2026-10', `2026-10-${String(day).padStart(2, '0')}`);
      const progress = Math.max(1 / 31, day / 31);
      expect(elapsed.share).toBe(progress);
      for (let spent = 0; spent <= 120_000; spent += 1_237) {
        const projected = Math.round(spent / progress);
        const label = total - spent < 0 ? 'Over budget' : day <= 3 ? 'Too early to tell' : projected > total ? 'Over budget pace' : 'Within budget pace';
        expect(paceOf(spent, total, elapsed)).toMatchObject({ projected, label });
      }
    }
  });

  it('measures finished and future months', () => {
    expect(monthElapsed('2026-02', '2026-03-01')).toMatchObject({ phase: 'finished', share: 1, daysLeft: 0 });
    expect(monthElapsed('2028-02', '2028-02-29')).toMatchObject({ phase: 'running', share: 1, daysLeft: 0 });
    expect(monthElapsed('2026-11', '2026-10-31')).toMatchObject({ phase: 'not-started', share: 0 });
  });

  it('measures each period over the dates the API counted', () => {
    const at = (over: Partial<Budget>, today: string) => budgetElapsed(budget(over), today);
    expect(at({ period: 'weekly', period_start: '2026-10-12', period_end: '2026-10-18' }, '2026-10-14')).toEqual({ phase: 'running', share: 3 / 7, daysLeft: 4, unit: 'week' });
    expect(at({ period: 'yearly', period_start: '2026-01-01', period_end: '2026-12-31' }, '2026-12-31')).toEqual({ phase: 'running', share: 1, daysLeft: 0, unit: 'year' });
    expect(at({ period: 'yearly', period_start: '2026-10-01', period_end: '2026-12-31' }, '2026-10-23')).toEqual({ phase: 'running', share: 0.25, daysLeft: 69, unit: 'budget period' });
    expect(at({ period: 'custom', period_start: '2026-10-10', period_end: '2026-10-19' }, '2026-10-14')).toEqual({ phase: 'running', share: 0.5, daysLeft: 5, unit: 'budget period' });
    expect(at({ period: 'custom', period_start: '2026-10-10', period_end: '2026-10-19' }, '2026-10-09')?.phase).toBe('not-started');
    expect(at({ period: 'custom', period_start: '2026-10-10', period_end: '2026-10-19' }, '2026-10-20')?.phase).toBe('finished');
    // A monthly budget that began mid-month is measured from its own start (QA-03).
    expect(at({ period_start: '2026-10-10' }, '2026-10-15')).toEqual({ phase: 'running', share: 6 / 22, daysLeft: 16, unit: 'budget period' });
  });

  it('adds spending dated after today once, instead of repeating it daily (BUG-052)', () => {
    const spend = (id: string, category: string, amount: string, date: string, type = 'expense') => ({ id, category, amount, date, type, note: '' });
    const txns = [
      spend('1', 'food', '100.00', '2026-10-05'), spend('2', 'Food', '300.00', '2026-10-25'), spend('3', 'food', '50.00', '2026-10-10'),
      spend('4', 'travel', '999.00', '2026-10-25'), spend('5', 'food', '999.00', '2026-10-25', 'income'),
    ];
    // Up to today 150 in 10 of 31 days, plus 300 later: 465 + 300.
    expect(budgetPace(budget({ spent: '450.00' }), '2026-10-10', txns)).toMatchObject({ projected: 76_500, later: 30_000, label: 'Within budget pace' });
  });

  it('says it is too early only in the first days of long periods', () => {
    expect(monthElapsed('2026-10', '2026-10-03').early).toBe(true);
    expect(monthElapsed('2026-10', '2026-10-04').early).toBeUndefined();
    expect(budgetElapsed(budget({ period: 'weekly', period_start: '2026-10-12', period_end: '2026-10-18' }), '2026-10-12')?.early).toBeUndefined();
  });

  it('says nothing when there is nothing to measure', () => {
    expect(budgetPace(budget({ active: false, period_start: null, period_end: null }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ period_start: undefined, period_end: undefined }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ period: 'custom', period_end: '9999-12-30' }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ amount: '0.00' }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ spent: 'broken' }), '2026-10-15')).toBeNull();
  });
});

// QA-02: the API says how much is dated after today, also outside the month on screen.
describe('spending dated after today, by kind of budget (BUG-055)', () => {
  const at = (over: Partial<Budget>, today: string) => budgetPace(budget({ amount: '20000.00', ...over }), today)!;
  it.each([
    // [name, budget, today, projection in rupees]
    ['weekly, the QA case: 200 / 2 x 7 + 12,000', { period: 'weekly', period_start: '2026-12-28', period_end: '2027-01-03', spent: '12200.00', spent_after_today: '12000.00' }, '2026-12-29', 12_700],
    ['monthly: 100 / 10 x 31 + 12,000', { spent: '12100.00', spent_after_today: '12000.00' }, '2026-10-10', 12_310],
    ['yearly: 7,300 / 73 x 365 + 1,000', { period: 'yearly', period_start: '2026-01-01', period_end: '2026-12-31', spent: '8300.00', spent_after_today: '1000.00' }, '2026-03-14', 37_500],
    ['custom: 500 / 5 x 20 + 4,000', { period: 'custom', period_start: '2026-10-20', period_end: '2026-11-08', spent: '4500.00', spent_after_today: '4000.00' }, '2026-10-24', 6_000],
    ['not started: only what is entered', { period: 'weekly', period_start: '2027-01-04', period_end: '2027-01-10', spent: '900.00', spent_after_today: '900.00' }, '2026-12-29', 900],
    ['finished: only what was spent', { period: 'weekly', period_start: '2026-12-14', period_end: '2026-12-20', spent: '900.00', spent_after_today: '0.00' }, '2026-12-29', 900],
    ['last day: nothing left to repeat', { period: 'weekly', period_start: '2026-12-28', period_end: '2027-01-03', spent: '900.00', spent_after_today: '0.00' }, '2027-01-03', 900],
  ] as [string, Partial<Budget>, string, number][])('%s', (_name, over, today, rupees) => {
    expect(at(over, today).projected).toBe(rupees * 100);
  });

  it.each([
    ['weekly across two months', { period: 'weekly', period_start: '2026-12-28', period_end: '2027-01-03' }],
    ['yearly', { period: 'yearly', period_start: '2026-01-01', period_end: '2026-12-31' }],
    ['custom', { period: 'custom', period_start: '2026-12-01', period_end: '2026-12-31' }],
  ] as [string, Partial<Budget>][])('makes no estimate for a %s budget when an older API leaves out what is later', (_name, over) => {
    expect(budgetPace(budget({ amount: '20000.00', spent: '12200.00', ...over }), '2026-12-29')).toBeNull();
    // A finished period needs no estimate.
    expect(budgetPace(budget({ amount: '20000.00', spent: '12200.00', ...over }), '2027-02-01')).toMatchObject({ projected: 1_220_000, label: 'Within budget' });
  });

  it('counts a leap day', () => {
    expect(at({ period_start: '2028-02-01', period_end: '2028-02-29', spent: '1000.00', spent_after_today: '0.00' }, '2028-02-10').projected).toBe(290_000);
  });
});

// QA-03: a monthly budget is judged over its own dates.
describe('monthly budgets that do not cover the whole month (BUG-056)', () => {
  const december = (from: string, spent: string, today: string, amount = '3000.00', to = '2026-12-31') => {
    const item = budget({ amount, spent, spent_after_today: '0.00', period_start: from, period_end: to });
    const pace = budgetPace(item, today)!;
    return { ...pace, text: explainPace(pace, toPaise(spent), toPaise(amount), 'your food budget', money) };
  };
  it('from the 20th, the QA case: 2,000 / 5 x 12', () => {
    expect(december('2026-12-20', '2000.00', '2026-12-24')).toMatchObject({
      projected: 480_000, label: 'Over budget pace',
      text: "You've used 67% of your food budget, but only 42% of the budget period has passed. You're spending faster than planned. At this rate you would spend about ₹4,800.",
    });
  });
  it('from the 1st: the whole month, as before', () => {
    expect(december('2026-12-01', '2000.00', '2026-12-24')).toMatchObject({ projected: 258_333, label: 'Within budget pace', elapsed: { unit: 'month', share: 24 / 31 } });
  });
  it('waits for its first three days, then judges', () => {
    expect(december('2026-12-20', '500.00', '2026-12-22').label).toBe('Too early to tell');
    expect(december('2026-12-20', '500.00', '2026-12-23').label).toBe('Within budget pace');
  });
  it('that starts on the last day', () => {
    expect(december('2026-12-31', '100.00', '2026-12-30').label).toBe('Not started');
    expect(december('2026-12-31', '100.00', '2026-12-31')).toMatchObject({ projected: 10_000, label: 'Within budget pace' });
    expect(december('2026-12-31', '3100.00', '2026-12-31')).toMatchObject({ label: 'Over budget', text: "You've spent ₹100 more than your food budget." });
  });
  it('overspent, and ended before the month did', () => {
    expect(december('2026-12-15', '3500.00', '2026-12-20').text).toBe("You've spent ₹500 more than your food budget, with 11 days left in the budget period.");
    expect(december('2026-12-01', '900.00', '2026-12-15', '3000.00', '2026-12-10')).toMatchObject({ projected: 90_000, label: 'Within budget' });
  });
});

describe('all monthly budgets together', () => {
  const spend = (amount: string, date: string, category = 'food') => ({ id: date + amount, category, amount, date, type: 'expense', note: '' });
  const item = (id: string, over: Partial<Budget>) => budget({ id, period_start: '2026-12-01', period_end: '2026-12-31', spent_after_today: '0.00', ...over });

  it('counts an expense once when two budgets share a category (BUG-054)', () => {
    const txns = [spend('800.00', '2026-12-01'), spend('500.00', '2026-12-02', 'travel')];
    const { pace, spent } = monthlyPace([item('a', { spent: '800.00' }), item('b', { amount: '500.00', spent: '800.00' })], txns, '2026-12', '2026-12-29', 150_000);
    expect(spent).toBe(80_000);
    expect(pace).toMatchObject({ status: 'on-pace', projected: 85_517 }); // 800 / 29 x 31
  });

  it('counts a later expense once, and joins partly overlapping dates', () => {
    const txns = [spend('300.00', '2026-12-12'), spend('100.00', '2026-12-05'), spend('400.00', '2026-12-28')];
    const budgets = [item('a', { period_start: '2026-12-05', period_end: '2026-12-15', spent: '400.00' }), item('b', { period_start: '2026-12-10', spent: '700.00', spent_after_today: '400.00' })];
    // Joined: 5 to 31 December, 27 days, 9 passed. 400 / 9 x 27 + 400.
    const { pace, spent } = monthlyPace(budgets, txns, '2026-12', '2026-12-13', 200_000);
    expect(spent).toBe(80_000);
    expect(pace).toMatchObject({ projected: 160_000, later: 40_000, elapsed: { share: 9 / 27, unit: 'budget period' } });
  });

  it('projects each budget over its own days when they differ', () => {
    const budgets = [item('a', { amount: '3100.00', spent: '1200.00' }), item('b', { category: 'fuel', amount: '3000.00', spent: '2000.00', period_start: '2026-12-20' })];
    // 1,200 / 24 x 31 + 2,000 / 5 x 12 = 1,550 + 4,800.
    const { pace, spent } = monthlyPace(budgets, [], '2026-12', '2026-12-24', 610_000);
    expect(pace).toMatchObject({ projected: 635_000, status: 'over-pace', elapsed: { unit: 'month', mixed: true } });
    expect(explainPace(pace, spent, 610_000, 'your monthly budgets', money)).toBe("You've used 52% of your monthly budgets. Some of them cover only part of the month. At this rate you would spend about ₹6,350.");
  });

  it('does not extend a budget in its first days, or one that has not started', () => {
    const budgets = [item('a', { spent: '1200.00' }), item('b', { category: 'fuel', spent: '900.00', period_start: '2026-12-24' }), item('c', { category: 'rent', period_start: '2026-12-30' })];
    expect(monthlyPace(budgets, [], '2026-12', '2026-12-24', 600_000).pace.projected).toBe(245_000); // 1,550 + 900
  });

  it('gives the plain month result when all cover the whole month', () => {
    const budgets = [item('a', { spent: '333.33' }), item('b', { category: 'fuel', spent: '666.68' })];
    expect(monthlyPace(budgets, [], '2026-12', '2026-12-03', 200_000).pace.label).toBe('Too early to tell');
    for (let day = 4; day <= 31; day += 1) {
      const today = `2026-12-${String(day).padStart(2, '0')}`;
      expect(monthlyPace(budgets, [], '2026-12', today, 200_000).pace).toEqual(paceOf(100_001, 200_000, monthElapsed('2026-12', today)));
    }
  });
});

describe('explanation', () => {
  it.each([
    ['nothing spent', '0.00', '2026-10-15', 'Within budget pace', "You haven't used any of your food budget yet. 48% of the month has passed."],
    ['below, on pace', '250.00', '2026-10-15', 'Within budget pace', "You've used 25% of your food budget, and 48% of the month has passed. At this rate you would stay within budget."],
    ['below, over pace', '800.00', '2026-10-15', 'Over budget pace', "You've used 80% of your food budget, but only 48% of the month has passed. You're spending faster than planned. At this rate you would spend about ₹1,654."],
    ['same rounded share', '484.00', '2026-10-15', 'Over budget pace', "You've used 48% of your food budget, and 48% of the month has passed. You're spending slightly faster than planned. At this rate you would spend about ₹1,001."],
    ['exactly at budget', '1000.00', '2026-10-15', 'Over budget pace', "You've used all of your food budget, and 48% of the month has passed. Any more spending will go over it."],
    ['exactly at budget, last day', '1000.00', '2026-10-31', 'Within budget pace', "You've used all of your food budget, and 100% of the month has passed. Any more spending will go over it."],
    ['above budget', '1355.00', '2026-10-15', 'Over budget', "You've spent ₹355 more than your food budget, with 16 days left in the month."],
    ['above budget, one day left', '1355.00', '2026-10-30', 'Over budget', "You've spent ₹355 more than your food budget, with 1 day left in the month."],
    ['above budget, finished', '1355.00', '2026-11-02', 'Over budget', "You've spent ₹355 more than your food budget."],
    ['finished within budget', '450.00', '2026-11-02', 'Within budget', 'The month has finished. You used 45% of your food budget.'],
    ['finished without spending', '0.00', '2026-11-02', 'Within budget', 'The month has finished. You used none of your food budget.'],
    ['finished exactly at budget', '1000.00', '2026-11-02', 'Within budget', 'The month has finished. You used all of your food budget.'],
    ['not started', '0.00', '2026-09-30', 'Not started', "The month hasn't started yet."],
    ['not started, already used', '100.00', '2026-09-30', 'Not started', "The month hasn't started yet. You've already used 10% of your food budget."],
    ['a very small share', '1.00', '2026-10-15', 'Within budget pace', "You've used less than 1% of your food budget, and 48% of the month has passed. At this rate you would stay within budget."],
    ['almost everything', '999.00', '2026-10-31', 'Within budget pace', "You've used more than 99% of your food budget, and 100% of the month has passed. You are within budget."],
  ])('%s', (_name, spent, today, label, text) => {
    expect(say(budget({ spent }), today)).toEqual([label, text]);
  });
});
