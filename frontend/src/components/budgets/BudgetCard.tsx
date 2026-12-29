import type { Budget, Transaction } from '../../types/transaction';
import { budgetPace, explainPace } from '../../utils/budgetPace';
import { dayLabel, todayISO } from '../../utils/date';
import { ratio, toPaise, type Paise } from '../../utils/money';
import { useMoney } from '../../utils/moneyFormat';
import PaceBadge from './PaceBadge';

const UNIT_LABELS = { week: 'Week', month: 'Month', year: 'Year', 'budget period': 'Time' };

function countingText({ active, period_start: start, period_end: end }: Budget): string {
  if (active === false || !start || !end) return '';
  return end.startsWith('9999') ? `Counting from ${dayLabel(start)}, no end date` : `Counting ${dayLabel(start)} to ${dayLabel(end)}`;
}

export default function BudgetCard({ budget, txns, spent, remaining, onEdit, onDelete }: {
  budget: Budget;
  /** Entries of the month on screen, to spot spending dated after today. */
  txns: Transaction[];
  spent: Paise;
  remaining: Paise;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const money = useMoney();
  const exact = (amount: Paise) => money(amount, { decimals: 'auto' });
  const total = toPaise(budget.amount);
  const used = Math.max(0, ratio(spent, total) * 100); // uncapped
  const pace = budgetPace(budget, todayISO(), txns);
  const counting = countingText(budget);
  const passed = pace ? Math.round(pace.elapsed.share * 100) : 0;
  const time = pace && `${UNIT_LABELS[pace.elapsed.unit]} ${passed}% passed`;

  return (
    <article className={`flex flex-col rounded-lg border border-[#252930] bg-[#0B0D10] p-4 ${budget.active === false ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 break-words text-sm font-bold uppercase tracking-[0.08em] text-[#ECEAE4]">{budget.category}</h3>
        {pace && <PaceBadge pace={pace} />}
      </div>
      <p className="mt-1 text-xs text-[#A3A8B0]">
        <span className="capitalize">{budget.period}</span>
        {!counting && ` · starts ${dayLabel(budget.start_date)}`}
        {budget.end_date && budget.end_date.slice(0, 10) !== budget.period_end?.slice(0, 10) ? ` · ends ${dayLabel(budget.end_date)}` : ''}
      </p>
      {counting && <p className="mt-1 text-xs text-[#A3A8B0]">{counting}</p>}
      {budget.active === false && <p className="mt-1 text-xs text-[#A3A8B0]">Not active in this month</p>}
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-3">
        <span className={`text-xl font-black ${remaining < 0 ? 'text-[#FF7A6B]' : 'text-[#ECEAE4]'}`}>
          {remaining < 0 ? `${exact(-remaining)} over` : `${exact(remaining)} left`}
        </span>
        <span className="text-xs text-[#A3A8B0]">of {exact(total)} budget</span>
      </div>
      <div role="img" aria-label={`${budget.category} budget usage: ${Math.round(used)}% spent${pace ? `, ${passed}% of the time passed` : ''}`} className="relative mt-3 h-2 rounded-full bg-[#1F232A]">
        <div className={`h-full rounded-full ${used > 100 ? 'bg-[#FF7A6B]' : 'bg-[#ECEAE4]'}`} style={{ width: `${Math.min(100, used)}%` }} />
        {pace && <div className="absolute -bottom-1 -top-1 w-0.5 bg-[#F2B544]" style={{ left: `min(${pace.elapsed.share * 100}%, calc(100% - 2px))` }} />}
      </div>
      <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-xs text-[#A3A8B0]">
        <span className={used > 100 ? 'text-[#FF7A6B]' : undefined}>Spent {exact(spent)} · {Math.round(used)}%</span>
        {time && <span className="text-[#F2B544]">{time}</span>}
      </div>
      {pace && <p className="mt-3 text-sm text-[#ECEAE4]">{explainPace(pace, spent, total, `your ${budget.category} budget`, exact)}</p>}
      <div className="mt-auto flex justify-end gap-2 pt-2 text-[10px] uppercase tracking-widest">
        <button type="button" onClick={onEdit} className="min-h-11 px-3 text-[#ECEAE4] hover:text-white">Edit</button>
        <button type="button" onClick={onDelete} className="min-h-11 px-3 text-[#FF7A6B]">Delete</button>
      </div>
    </article>
  );
}
