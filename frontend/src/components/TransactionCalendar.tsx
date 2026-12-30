import { useContext } from 'react';
import type { Transaction } from '../types/transaction';
import { daysInMonth, monthDateFromKey, monthName, todayISO, weekdayLabel } from '../utils/date';
import { compactPaise, toPaise, type Paise } from '../utils/money';
import { MoneyFormatContext, useMoney } from '../utils/moneyFormat';

/** From the lighter to the heavier days of the month. */
const HEAT = ['bg-heat-1', 'bg-heat-2', 'bg-heat-3'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const sumPaiseOf = (days: Record<string, Paise>) => Object.values(days).reduce((sum, value) => sum + value, 0);

/** The viewed month, one button per day, with what was spent. Choosing a day filters the list; again shows all days. */
export default function TransactionCalendar({ txns, selectedMonth, selectedDay, onSelect }: {
  /** Entries of the viewed month. */
  txns: Transaction[];
  selectedMonth: string;
  selectedDay: string;
  onSelect: (date: string) => void;
}) {
  const money = useMoney();
  const { grouping } = useContext(MoneyFormatContext);
  const today = todayISO();
  const { year, month } = monthDateFromKey(selectedMonth);
  const spent: Record<string, Paise> = {};
  const income: Record<string, Paise> = {};
  for (const txn of txns) {
    if (txn.type.toLowerCase() === 'income') income[txn.date] = (income[txn.date] || 0) + toPaise(txn.amount);
    else spent[txn.date] = (spent[txn.date] || 0) + toPaise(txn.amount);
  }
  // By rank, not by share: one very large expense, such as rent, would make every other day look the same.
  const amounts = [...new Set(Object.values(spent).filter((total) => total > 0))];
  const heat = (total: Paise) => HEAT[Math.ceil((amounts.filter((other) => other <= total).length / amounts.length) * HEAT.length) - 1];
  const count = selectedDay ? txns.filter((txn) => txn.date === selectedDay).length : 0;
  const daysSoFar = selectedMonth < today.slice(0, 7) ? daysInMonth(selectedMonth) : selectedMonth === today.slice(0, 7) ? Number(today.slice(8)) : 0;
  const freeDays = daysSoFar - Object.keys(spent).filter((date) => date <= today && spent[date] > 0).length;
  const figures: [string, Paise][] = selectedDay
    ? [['Spent', spent[selectedDay] || 0], ['Income', income[selectedDay] || 0]]
    : [['Spent', sumPaiseOf(spent)], ['Income', sumPaiseOf(income)]];

  return (
    <aside className="self-start rounded-xl border border-line bg-panel p-4 xl:sticky xl:top-5">
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-ink">Filter by day</h2>
        <span className="text-[13px] text-muted">{monthName(selectedMonth)} {year}</span>
      </div>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-center text-xs text-faint">
        {WEEKDAYS.map((day) => <div key={day}>{day}</div>)}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {Array.from({ length: daysInMonth(selectedMonth) }, (_, index) => index + 1).map((day) => {
          const date = `${selectedMonth}-${String(day).padStart(2, '0')}`;
          const total = spent[date] || 0;
          const used = total > 0 || date in income;
          const selected = selectedDay === date;
          const look = selected ? 'bg-accent text-on-accent'
            : used ? `${total > 0 ? heat(total) : 'bg-raised'} text-ink hover:ring-1 hover:ring-muted` : 'text-muted hover:bg-raised';
          return (
            <button
              key={date}
              type="button"
              // A day still to come has nothing to show, unless an entry such as rent is dated ahead.
              disabled={date > today && !used}
              style={day === 1 ? { gridColumnStart: new Date(year, month, 1).getDay() + 1 } : undefined}
              onClick={() => onSelect(selected ? '' : date)}
              aria-current={date === today ? 'date' : undefined}
              aria-label={`${date}${total ? `, expenses ${money(total)}` : ', no expenses'}${date in income ? `, income ${money(income[date])}` : ''}${selected ? ', selected' : ''}`}
              className={`relative flex h-12 min-w-0 flex-col items-center justify-center rounded-lg transition-colors disabled:opacity-40 ${look} ${date === today && !selected ? 'ring-1 ring-accent' : ''}`}
            >
              <span className={`text-sm leading-5 ${used || date === today ? 'font-semibold' : ''}`}>{day}</span>
              {total > 0 && <span className="max-w-full truncate text-[11px] leading-4">{compactPaise(total, grouping)}</span>}
              {date in income && <span className={`absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full ${selected ? 'bg-on-accent' : 'bg-income'}`} />}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted">
        <span className="flex items-center gap-1.5">Spent less {HEAT.map((shade) => <span key={shade} aria-hidden="true" className={`h-3 w-3 rounded-sm ${shade}`} />)} more</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-income" />Income</span>
      </div>
      <section aria-label="Calendar summary" className="mt-4 border-t border-line pt-3">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-ink">{selectedDay ? weekdayLabel(selectedDay) : 'Whole month'}</h3>
          {selectedDay
            ? <button type="button" onClick={() => onSelect('')} className="min-h-11 text-sm font-bold text-accent">Show all days</button>
            : daysSoFar > 0 && <span className="text-[13px] text-muted">{freeDays} {freeDays === 1 ? 'day' : 'days'} without spending</span>}
        </div>
        <dl className="grid grid-cols-2 gap-3">
          {figures.map(([name, value]) => (
            <div key={name} className="min-w-0">
              <dt className="text-xs text-muted">{name}</dt>
              <dd className={`mt-0.5 break-words text-base font-bold ${name === 'Income' && value > 0 ? 'text-income' : 'text-ink'}`}>{money(value)}</dd>
            </div>
          ))}
        </dl>
        {selectedDay && <p className="mt-2 text-[13px] text-muted">{count === 0 ? 'No entries on this day' : `${count} ${count === 1 ? 'entry' : 'entries'} on this day`}</p>}
      </section>
    </aside>
  );
}
