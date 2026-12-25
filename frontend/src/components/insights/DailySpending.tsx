import { useState, type KeyboardEvent } from 'react';
import type { DaySpend } from '../../utils/insights';
import { useMoney } from '../../utils/moneyFormat';

/**
 * Spending per day. The chosen day is read out in text above the columns, so it works
 * with touch, mouse and arrow keys alike; the table holds every value.
 */
export default function DailySpending({ days, highest, monthShort }: { days: DaySpend[]; highest: DaySpend; monthShort: string }) {
  const money = useMoney();
  const [chosen, setChosen] = useState<number | null>(null);
  const shown = days[(chosen ?? highest.day) - 1] ?? highest;
  const move = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    setChosen(Math.min(days.length, Math.max(1, shown.day + step)));
  };
  return (
    <div>
      <p aria-live="polite" className="text-sm text-[#A3A8B0]">
        <strong className="text-lg text-[#ECEAE4]">{money(shown.amount)}</strong> on {shown.day} {monthShort}
        {shown.day === highest.day && ' · highest day'}
      </p>
      <div
        role="slider" tabIndex={0} onKeyDown={move} aria-label="Spending by day" aria-valuemin={1} aria-valuemax={days.length}
        aria-valuenow={shown.day} aria-valuetext={`${shown.day} ${monthShort}: ${money(shown.amount)}`}
        className="mt-4 flex h-36 items-stretch border-b border-[#353A42]"
      >
        {days.map((day) => (
          <div
            key={day.day} data-day={day.day} onPointerEnter={() => setChosen(day.day)} onPointerDown={() => setChosen(day.day)}
            className="flex min-w-0 flex-1 cursor-pointer items-end justify-center px-px"
          >
            <div
              className={`w-full max-w-6 rounded-t ${day.day === shown.day ? 'bg-[#ECEAE4]' : 'bg-[#8C8A83]'}`}
              style={{ height: day.amount > 0 ? `max(3px, ${(day.amount / highest.amount) * 100}%)` : 0 }}
            />
          </div>
        ))}
      </div>
      <div aria-hidden="true" className="mt-1.5 flex justify-between text-[11px] text-[#858B95]">
        <span>1</span><span>{Math.ceil(days.length / 2)}</span><span>{days.length}</span>
      </div>
      <details className="mt-3 text-xs text-[#A3A8B0]">
        <summary className="cursor-pointer py-1">Show as a table</summary>
        <table className="mt-2 w-full text-left">
          <thead><tr><th scope="col" className="py-1 font-normal">Day</th><th scope="col" className="py-1 text-right font-normal">Spent</th></tr></thead>
          <tbody>
            {days.filter((day) => day.amount > 0).map((day) => (
              <tr key={day.day} className="border-t border-[#1C1F25]"><td className="py-1.5">{day.day} {monthShort}</td><td className="py-1.5 text-right text-[#ECEAE4]">{money(day.amount)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
