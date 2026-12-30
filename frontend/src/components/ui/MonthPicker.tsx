import { useEffect, useRef, useState } from 'react';
import { currentMonthKey, monthDateFromKey, monthName, shiftMonthKey } from '../../utils/date';
import NavIcon from './NavIcon';
import { useEscapeToClose } from './useEscapeToClose';

const ARROW = 'flex h-11 w-10 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:text-bright';

/** The month on screen: a step back or forward, or any month from a list by year. */
export default function MonthPicker({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const chosen = useRef<HTMLButtonElement>(null);
  const thisMonth = currentMonthKey();
  const shown = `${monthName(value, 'short')} ${monthDateFromKey(value).year}`;

  const close = () => { setOpen(false); trigger.current?.focus(); };
  const choose = (month: string) => { onChange(month); close(); };
  useEscapeToClose(open, close);
  useEffect(() => {
    if (!open) return undefined;
    chosen.current?.focus();
    const closeOutside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    // On phones the list is as wide as the top bar, which is the positioned parent there.
    <div ref={root} className="sm:relative">
      <div className={`flex h-11 items-center rounded-md border bg-panel ${open ? 'border-muted' : 'border-line-strong'}`}>
        <button type="button" onClick={() => onChange(shiftMonthKey(value, -1))} aria-label="Previous month" className={ARROW}><span className="rotate-90"><NavIcon name="chevron" /></span></button>
        <button
          ref={trigger}
          type="button"
          aria-label={`Change month, ${shown}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => { setYear(monthDateFromKey(value).year); setOpen(!open); }}
          className="h-full w-20 whitespace-nowrap rounded-md text-center text-sm font-bold text-ink"
        >
          {shown}
        </button>
        <button type="button" onClick={() => onChange(shiftMonthKey(value, 1))} aria-label="Next month" className={ARROW}><span className="-rotate-90"><NavIcon name="chevron" /></span></button>
      </div>
      {open && (
        <div role="dialog" aria-label="Choose a month" className="absolute right-0 z-30 mt-2 rounded-xl border border-line-strong bg-panel p-3 shadow-2xl shadow-shade max-sm:left-0 sm:w-72">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => setYear(year - 1)} aria-label="Previous year" className={ARROW}><span className="rotate-90"><NavIcon name="chevron" /></span></button>
            <span aria-live="polite" className="text-sm font-bold text-ink">{year}</span>
            <button type="button" onClick={() => setYear(year + 1)} aria-label="Next year" className={ARROW}><span className="-rotate-90"><NavIcon name="chevron" /></span></button>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-1">
            {Array.from({ length: 12 }, (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`).map((month) => (
              <button
                key={month}
                ref={month === value ? chosen : undefined}
                type="button"
                aria-label={`${monthName(month)} ${year}`}
                aria-pressed={month === value}
                aria-current={month === thisMonth ? 'date' : undefined}
                onClick={() => choose(month)}
                className={`h-11 rounded-lg text-sm transition-colors ${month === value
                  ? 'bg-accent font-bold text-on-accent'
                  : month === thisMonth ? 'font-bold text-accent hover:bg-raised' : 'text-ink hover:bg-raised'}`}
              >
                {monthName(month, 'short')}
              </button>
            ))}
          </div>
          {value !== thisMonth && (
            <button type="button" onClick={() => choose(thisMonth)} className="mt-2 h-11 w-full rounded-lg text-sm font-bold text-accent hover:bg-raised">Go to this month</button>
          )}
        </div>
      )}
    </div>
  );
}
