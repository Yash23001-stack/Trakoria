import type { ReactNode } from 'react';
import NavIcon from './NavIcon';

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel p-5 md:p-6 ${className}`}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-muted">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = { muted: 'text-ink', income: 'text-income', good: 'text-accent', bad: 'text-danger' };

/** A figure that opens the details behind it. */
export function MetricCard({ label, value, note, tone = 'muted', open, controls, onToggle }: {
  label: string; value: string; note: string; tone?: keyof typeof TONES; open: boolean; controls: string; onToggle: () => void;
}) {
  return (
    <button
      type="button" onClick={onToggle} aria-expanded={open} aria-controls={open ? controls : undefined}
      className={`flex min-w-0 flex-col rounded-xl border bg-panel p-4 text-left transition-colors sm:p-5 ${open ? 'border-ink' : 'border-line hover:border-muted'}`}
    >
      <span className="flex w-full items-start justify-between gap-2 text-sm font-semibold text-muted">
        {label}<span className={`transition-transform ${open ? 'rotate-180' : ''}`}><NavIcon name="chevron" /></span>
      </span>
      <span className={`mt-3 max-w-full break-words text-xl font-bold sm:text-2xl ${TONES[tone]}`}>{value}</span>
      <span className="mt-1 text-xs text-muted">{note}</span>
    </button>
  );
}
