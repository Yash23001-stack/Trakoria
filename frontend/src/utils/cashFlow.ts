import type { Paise } from './money';

type BudgetSide = {
  remaining: Paise;
  /** Expenses that no monthly budget covers. */
  outside: Paise;
  /** Being used faster than planned, although still within budget. */
  tooFast: boolean;
};

export type CashFlowMessage = {
  /** `{amount}` marks where the amount goes, so that the screen can colour it. */
  headline: string;
  amount: string | null;
  tone: 'good' | 'bad' | 'plain';
  /** At most one short line that puts the headline in context. */
  detail: string;
};

/** The one message at the top of Overview: whether more came in than went out. */
export function describeCashFlow(earned: Paise, spent: Paise, budgets: BudgetSide | null, money: (amount: Paise) => string): CashFlowMessage {
  if (earned === 0 && spent === 0) return { headline: 'No income or expenses this month yet', amount: null, tone: 'plain', detail: '' };
  const net = earned - spent;
  const detail = budgets ? besideBudgets(earned, net, budgets, money) : '';
  if (earned === 0) {
    return { headline: 'You spent {amount}', amount: money(spent), tone: 'plain', detail: ['No income added for this month yet.', detail].filter(Boolean).join(' ') };
  }
  if (net < 0) return { headline: 'You spent {amount} more than you earned', amount: money(-net), tone: 'bad', detail };
  if (net > 0) return { headline: 'You earned {amount} more than you spent', amount: money(net), tone: 'good', detail };
  return { headline: 'You spent exactly what you earned', amount: null, tone: 'plain', detail };
}

function besideBudgets(earned: Paise, net: Paise, { remaining, outside, tooFast }: BudgetSide, money: (amount: Paise) => string): string {
  if (remaining < 0) return `You are ${money(-remaining)} over your monthly budgets.`;
  if (net >= 0) return tooFast ? 'You are using your monthly budgets faster than planned.' : '';
  if (remaining === 0 || earned === 0) return '';
  // Without the outside spending there would be no shortfall; otherwise the budgets themselves exceed the income.
  return outside >= -net
    ? `${money(outside)} of your spending was outside your monthly budgets.`
    : 'Your monthly budgets add up to more than your income.';
}
