import { useEffect, useMemo, useState } from 'react';
import CategoryBars from '../../components/insights/CategoryBars';
import DailySpending from '../../components/insights/DailySpending';
import InsightDetails, { type Detail } from '../../components/insights/InsightDetails';
import { Card, MetricCard } from '../../components/ui/Card';
import { usePreviousMonth, type LoadMonth } from '../../hooks/usePreviousMonth';
import type { Budget, Transaction } from '../../types/transaction';
import { monthName, shiftMonthKey, todayISO } from '../../utils/date';
import { budgetsAtRisk, monthInsights, monthNotes, previousComparison, type Note } from '../../utils/insights';
import { toPaise } from '../../utils/money';
import { useMoney } from '../../utils/moneyFormat';

const NOTE_MARKS: Record<Note['tone'], { mark: string; color: string; label: string }> = {
  bad: { mark: '!', color: 'border-danger-line text-danger', label: 'Needs attention' },
  warn: { mark: '~', color: 'border-warn-line text-warn', label: 'Watch' },
  good: { mark: '✓', color: 'border-accent-line text-accent', label: 'Good' },
  info: { mark: 'i', color: 'border-line-strong text-muted', label: 'Note' },
};

export default function InsightsScreen({ txns, budgets, selectedMonth, loadMonth, onOpen }: {
  txns: Transaction[]; budgets: Budget[]; selectedMonth: string; loadMonth?: LoadMonth;
  onOpen?: (screen: 'transactions' | 'budgets') => void;
}) {
  const money = useMoney();
  const today = todayISO();
  const [detail, setDetail] = useState<Detail | null>(null);
  // Scroll only when the details open below the edge of a small screen, so the cards stay in view.
  useEffect(() => {
    const panel = detail && document.getElementById('insight-details');
    if (panel && panel.getBoundingClientRect().top > window.innerHeight - 200) panel.scrollIntoView();
  }, [detail]);
  const card = (id: Detail) => ({ open: detail === id, controls: 'insight-details', onToggle: () => setDetail(detail === id ? null : id) });
  const month = useMemo(() => monthInsights(txns, selectedMonth, today), [selectedMonth, today, txns]);
  const previousMonth = shiftMonthKey(selectedMonth, -1);
  const previous = usePreviousMonth(previousMonth, loadMonth);
  const comparison = useMemo(
    () => (previous.txns ? previousComparison(previous.txns, selectedMonth, today) : null), [previous.txns, selectedMonth, today],
  );

  if (month.entryCount === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong p-10 text-center">
        <h2 className="text-lg font-bold text-ink">No entries in {monthName(selectedMonth)} yet</h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-muted">Add income or expenses, or choose another month, to see where your money goes.</p>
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
  const atRisk = budgetsAtRisk(active).length;
  const notes = monthNotes(month, budgets, comparison, selectedMonth, money);

  const noticed = notes.length > 0 && (
    <Card title="Worth noticing">
      <ul className="flex flex-col gap-3">
        {notes.map(({ tone, text }) => (
          <li key={text} className="flex items-start gap-3 text-sm text-ink">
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
        <MetricCard {...card('spent')} label="Spent" value={money(month.spent)} note={compared} />
        <MetricCard {...card('average')} label="Average per day" value={month.daysCounted > 0 ? money(month.averagePerDay) : '-'} note={month.daysCounted > 0 ? `Over ${month.daysCounted} ${month.daysCounted === 1 ? 'day' : 'days'}` : 'This month has not started'} />
        <MetricCard
          {...card('kept')} label={month.kept < 0 ? 'Overspent' : 'Kept'} value={money(Math.abs(month.kept))} tone={month.kept < 0 ? 'bad' : 'good'}
          note={month.earned > 0 ? `${money(month.earned)} income` : 'No income entered'}
        />
        <MetricCard {...card('risk')} label="Budgets at risk" value={active.length > 0 ? `${atRisk} of ${active.length}` : '-'} tone={atRisk > 0 ? 'bad' : 'muted'} note={active.length > 0 ? '80% or more used' : 'No active budgets'} />
      </div>
      {detail && <InsightDetails detail={detail} month={month} txns={txns.filter((txn) => txn.date.startsWith(selectedMonth))} budgets={budgets} comparison={comparison} compared={compared} selectedMonth={selectedMonth} onOpen={onOpen} />}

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
              <ol className="divide-y divide-line-soft">
                {month.largest.map((txn) => (
                  <li key={txn.id} className="flex items-center justify-between gap-3 py-3 text-sm first:pt-0 last:pb-0">
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{txn.note || txn.category}</span>
                      <span className="text-[11px] text-faint">{Number(txn.date.slice(8, 10))} {monthName(selectedMonth, 'short')} · {txn.category}</span>
                    </span>
                    <strong className="shrink-0 text-ink">{money(toPaise(txn.amount))}</strong>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        </div>
      ) : (
        <>
          <Card title="Where your money went"><p className="text-sm text-muted">No expenses this month.</p></Card>
          {noticed}
        </>
      )}
    </div>
  );
}
