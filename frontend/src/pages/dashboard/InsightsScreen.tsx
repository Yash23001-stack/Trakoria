import { useMemo } from 'react';
import CategoryBars from '../../components/insights/CategoryBars';
import DailySpending from '../../components/insights/DailySpending';
import { Card, MetricCard } from '../../components/ui/Card';
import { usePreviousMonth, type LoadMonth } from '../../hooks/usePreviousMonth';
import type { Budget, Transaction } from '../../types/transaction';
import { monthName, shiftMonthKey, todayISO } from '../../utils/date';
import { monthInsights, monthNotes, previousComparison, type Note } from '../../utils/insights';
import { ratio, toPaise } from '../../utils/money';
import { useMoney } from '../../utils/moneyFormat';

const NOTE_MARKS: Record<Note['tone'], { mark: string; color: string; label: string }> = {
  bad: { mark: '!', color: 'border-[#5A2320] text-[#FF7A6B]', label: 'Needs attention' },
  warn: { mark: '~', color: 'border-[#5A4718] text-[#F2B544]', label: 'Watch' },
  good: { mark: '✓', color: 'border-[#1F5A35] text-[#4ADE80]', label: 'Good' },
  info: { mark: 'i', color: 'border-[#353A42] text-[#A3A8B0]', label: 'Note' },
};

export default function InsightsScreen({ txns, budgets, selectedMonth, loadMonth }: {
  txns: Transaction[]; budgets: Budget[]; selectedMonth: string; loadMonth?: LoadMonth;
}) {
  const money = useMoney();
  const today = todayISO();
  const month = useMemo(() => monthInsights(txns, selectedMonth, today), [selectedMonth, today, txns]);
  const previousMonth = shiftMonthKey(selectedMonth, -1);
  const previous = usePreviousMonth(previousMonth, loadMonth);
  const comparison = useMemo(
    () => (previous.txns ? previousComparison(previous.txns, selectedMonth, today) : null), [previous.txns, selectedMonth, today],
  );

  if (month.entryCount === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#353A42] p-10 text-center">
        <h2 className="text-lg font-bold text-[#ECEAE4]">No entries in {monthName(selectedMonth)} yet</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#A3A8B0]">Add income or expenses, or choose another month, to see where your money goes.</p>
      </div>
    );
  }

  const difference = comparison ? month.spentSoFar - comparison.spent : 0;
  const compared = previous.status === 'loading' ? `Comparing with ${monthName(previousMonth)}...`
    : !comparison ? `${monthName(previousMonth)} could not be loaded`
      : comparison.spent === 0 ? `Nothing spent in ${comparison.label}`
        : difference === 0 ? `Same as ${comparison.label}`
          : `${money(Math.abs(difference))} ${difference > 0 ? 'more' : 'less'} than ${comparison.label}`;
  const active = budgets.filter((budget) => budget.active !== false);
  const atRisk = active.filter((budget) => ratio(toPaise(budget.spent), toPaise(budget.amount)) >= 0.8).length;
  const notes = monthNotes(month, budgets, comparison, selectedMonth, money);

  const noticed = notes.length > 0 && (
    <Card title="Worth noticing">
      <ul className="flex flex-col gap-3">
        {notes.map(({ tone, text }) => (
          <li key={text} className="flex items-start gap-3 text-sm text-[#ECEAE4]">
            <span role="img" aria-label={NOTE_MARKS[tone].label} className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold ${NOTE_MARKS[tone].color}`}>{NOTE_MARKS[tone].mark}</span>
            <span className="first-letter:uppercase">{text}</span>
          </li>
        ))}
      </ul>
    </Card>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <MetricCard label="Spent" value={money(month.spent)} note={compared} />
        <MetricCard label="Average per day" value={month.daysCounted > 0 ? money(month.averagePerDay) : '-'} note={month.daysCounted > 0 ? `Over ${month.daysCounted} days` : 'This month has not started'} />
        <MetricCard
          label={month.kept < 0 ? 'Overspent' : 'Kept'} value={money(Math.abs(month.kept))} tone={month.kept < 0 ? 'bad' : 'good'}
          note={month.earned > 0 ? `${money(month.earned)} income` : 'No income entered'}
        />
        <MetricCard label="Budgets at risk" value={active.length > 0 ? `${atRisk} of ${active.length}` : '-'} tone={atRisk > 0 ? 'bad' : 'muted'} note={active.length > 0 ? '80% or more used' : 'No active budgets'} />
      </div>

      {month.highestDay ? (
        <div className="grid items-start gap-4 xl:grid-cols-2">
          <div className="flex flex-col gap-4">
            <Card title="Where your money went">
              <CategoryBars categories={month.categories} comparison={comparison && comparison.spent > 0 ? comparison : null} />
            </Card>
            {noticed}
          </div>
          <div className="flex flex-col gap-4">
            <Card title="Spending by day">
              <DailySpending key={selectedMonth} days={month.days} highest={month.highestDay} monthShort={monthName(selectedMonth, 'short')} />
            </Card>
            <Card title="Largest expenses">
              <ol className="divide-y divide-[#1C1F25]">
                {month.largest.map((txn) => (
                  <li key={txn.id} className="flex items-center justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                    <span className="min-w-0">
                      <span className="block truncate text-[#ECEAE4]">{txn.note || txn.category}</span>
                      <span className="text-[11px] text-[#858B95]">{Number(txn.date.slice(8, 10))} {monthName(selectedMonth, 'short')} · {txn.category}</span>
                    </span>
                    <strong className="shrink-0 text-[#ECEAE4]">{money(toPaise(txn.amount))}</strong>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        </div>
      ) : (
        <>
          <Card title="Where your money went"><p className="text-sm text-[#A3A8B0]">No expenses this month.</p></Card>
          {noticed}
        </>
      )}
    </div>
  );
}
