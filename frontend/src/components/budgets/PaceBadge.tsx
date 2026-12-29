import type { Pace } from '../../utils/budgetPace';

const STYLES = {
  'over-budget': 'border-danger-line bg-danger-tint text-danger',
  'over-pace': 'border-warn-line bg-warn-tint text-warn',
  'on-pace': 'border-accent-line bg-accent-tint text-accent',
  idle: 'border-line-strong bg-panel text-muted',
};

export default function PaceBadge({ pace }: { pace: Pace }) {
  const waiting = (pace.elapsed.phase === 'not-started' || pace.elapsed.early) && pace.status !== 'over-budget';
  return (
    <span className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-bold uppercase ${STYLES[waiting ? 'idle' : pace.status]}`}>
      {pace.label}
    </span>
  );
}
