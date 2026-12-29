import type { Paise } from './money';

type BudgetSide = {
  remaining: Paise;
  /** Expenses that no monthly budget covers. */
  outside: Paise;
  /** Being used faster than planned, although still within budget. */
  tooFast: boolean;
  /** Two monthly budgets share a category, so their figures count spending twice. */
  overlapping: boolean;
};

/** Says whether more came in than went out, and why the budgets can tell a different story. */
export function explainCashFlow(earned: Paise, spent: Paise, budgets: BudgetSide | null, money: (amount: Paise) => string): string {
  if (earned === 0 && spent === 0) return 'No income or expenses this month yet.';
  const net = earned - spent;
  const start = earned === 0 ? 'You have not added any income for this month, so your expenses make this negative.'
    : net < 0 ? `You spent ${money(-net)} more than you earned.`
      : net > 0 ? `You earned ${money(net)} more than you spent.` : 'You spent exactly what you earned.';
  const rest = budgets ? besideBudgets(earned, net, budgets, money) : '';
  return rest ? `${start} ${rest}` : start;
}

function besideBudgets(earned: Paise, net: Paise, { remaining, outside, tooFast, overlapping }: BudgetSide, money: (amount: Paise) => string): string {
  if (remaining < 0) return `You ${net < 0 ? 'also' : 'still'} spent ${money(-remaining)} more than your monthly budgets allow.`;
  if (net >= 0) return tooFast ? 'But you are using your monthly budgets faster than planned.' : '';
  if (remaining === 0) return '';
  const left = `You still have ${money(remaining)} left in your monthly budgets`;
  if (earned === 0 || overlapping) return `${left}. Budgets are limits you set and do not look at income.`;
  // Without the outside spending there would be no shortfall; otherwise the budgets themselves exceed the income.
  return outside >= -net
    ? `${left} because ${money(outside)} of your spending was outside them.`
    : `${left} because they add up to more than your income.`;
}
