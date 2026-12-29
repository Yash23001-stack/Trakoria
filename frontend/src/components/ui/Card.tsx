import type { ReactNode } from 'react';

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-line bg-panel p-5 md:p-6 ${className}`}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[11px] uppercase tracking-[0.16em] text-muted">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = { muted: 'text-ink', income: 'text-income', good: 'text-accent', bad: 'text-danger' };

export function MetricCard({ label, value, note, tone = 'muted' }: { label: string; value: string; note: string; tone?: keyof typeof TONES }) {
  return (
    <section className="min-w-0 rounded-xl border border-line bg-panel p-4 sm:p-5">
      <h2 className="text-[11px] uppercase tracking-[0.16em] text-muted">{label}</h2>
      <div className={`mt-3 break-words text-xl font-black sm:text-2xl ${TONES[tone]}`}>{value}</div>
      <p className="mt-1 text-xs text-muted">{note}</p>
    </section>
  );
}
