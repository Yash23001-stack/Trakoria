import { describe, expect, it } from 'vitest';
import type { Budget } from '../../types/transaction';
import { budgetElapsed, budgetPace, explainPace, monthElapsed, paceOf } from '../../utils/budgetPace';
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
        const label = total - spent < 0 ? 'Over budget' : projected > total ? 'Over pace' : 'On pace';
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
    // A monthly budget that began mid-month follows the whole month, as Overview does.
    expect(at({ period_start: '2026-10-10' }, '2026-10-15')?.share).toBe(15 / 31);
  });

  it('says nothing when there is nothing to measure', () => {
    expect(budgetPace(budget({ active: false, period_start: null, period_end: null }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ period_start: undefined, period_end: undefined }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ period: 'custom', period_end: '9999-12-30' }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ amount: '0.00' }), '2026-10-15')).toBeNull();
    expect(budgetPace(budget({ spent: 'broken' }), '2026-10-15')).toBeNull();
  });
});

describe('explanation', () => {
  it.each([
    ['nothing spent', '0.00', '2026-10-15', 'On pace', "You haven't used any of your food budget yet. 48% of the month has passed."],
    ['below, on pace', '250.00', '2026-10-15', 'On pace', "You've used 25% of your food budget, and 48% of the month has passed. You're spending within your plan."],
    ['below, over pace', '800.00', '2026-10-15', 'Over pace', "You've used 80% of your food budget, but only 48% of the month has passed. You're spending faster than planned. At this rate you would spend about ₹1,654."],
    ['same rounded share', '484.00', '2026-10-15', 'Over pace', "You've used 48% of your food budget, and 48% of the month has passed. You're spending slightly faster than planned. At this rate you would spend about ₹1,001."],
    ['exactly at budget', '1000.00', '2026-10-15', 'Over pace', "You've used all of your food budget, and 48% of the month has passed. Any more spending will go over it."],
    ['exactly at budget, last day', '1000.00', '2026-10-31', 'On pace', "You've used all of your food budget, and 100% of the month has passed. Any more spending will go over it."],
    ['above budget', '1355.00', '2026-10-15', 'Over budget', "You've spent ₹355 more than your food budget, with 16 days left in the month."],
    ['above budget, one day left', '1355.00', '2026-10-30', 'Over budget', "You've spent ₹355 more than your food budget, with 1 day left in the month."],
    ['above budget, finished', '1355.00', '2026-11-02', 'Over budget', "You've spent ₹355 more than your food budget."],
    ['finished within budget', '450.00', '2026-11-02', 'Within budget', 'The month has finished. You used 45% of your food budget.'],
    ['finished without spending', '0.00', '2026-11-02', 'Within budget', 'The month has finished. You used none of your food budget.'],
    ['finished exactly at budget', '1000.00', '2026-11-02', 'Within budget', 'The month has finished. You used all of your food budget.'],
    ['not started', '0.00', '2026-09-30', 'Not started', "The month hasn't started yet."],
    ['not started, already used', '100.00', '2026-09-30', 'Not started', "The month hasn't started yet. You've already used 10% of your food budget."],
    ['a very small share', '1.00', '2026-10-15', 'On pace', "You've used less than 1% of your food budget, and 48% of the month has passed. You're spending within your plan."],
    ['almost everything', '999.00', '2026-10-31', 'On pace', "You've used more than 99% of your food budget, and 100% of the month has passed. You're spending within your plan."],
  ])('%s', (_name, spent, today, label, text) => {
    expect(say(budget({ spent }), today)).toEqual([label, text]);
  });
});
