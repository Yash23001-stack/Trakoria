import type { Pace } from '../../utils/budgetPace';

const STYLES = {
  'over-budget': 'border-[#5A2320] bg-[#1A0F0E] text-[#FF7A6B]',
  'over-pace': 'border-[#5A4718] bg-[#1C180E] text-[#F2B544]',
  'on-pace': 'border-[#1F5A35] bg-[#0E1611] text-[#4ADE80]',
  idle: 'border-[#353A42] bg-[#111317] text-[#A3A8B0]',
};

export default function PaceBadge({ pace }: { pace: Pace }) {
  const waiting = (pace.elapsed.phase === 'not-started' || pace.elapsed.early) && pace.status !== 'over-budget';
  return (
    <span className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[11px] font-bold uppercase ${STYLES[waiting ? 'idle' : pace.status]}`}>
      {pace.label}
    </span>
  );
}
