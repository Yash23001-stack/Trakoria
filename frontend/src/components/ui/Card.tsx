import type { ReactNode } from 'react';

export function Card({ title, action, children, className = '' }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-xl border border-[#252930] bg-[#111317] p-5 md:p-6 ${className}`}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const TONES = { muted: 'text-[#ECEAE4]', income: 'text-[#7DD3FC]', good: 'text-[#4ADE80]', bad: 'text-[#FF7A6B]' };

export function MetricCard({ label, value, note, tone = 'muted' }: { label: string; value: string; note: string; tone?: keyof typeof TONES }) {
  return (
    <section className="min-w-0 rounded-xl border border-[#252930] bg-[#111317] p-4 sm:p-5">
      <h2 className="text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">{label}</h2>
      <div className={`mt-3 break-words text-xl font-black sm:text-2xl ${TONES[tone]}`}>{value}</div>
      <p className="mt-1 text-xs text-[#A3A8B0]">{note}</p>
    </section>
  );
}
