interface MoreScreensProps {
  onOpen: (screen: 'insights' | 'data' | 'help') => void;
}

const SCREENS = [
  { id: 'insights', label: 'Insights', detail: 'Top category and budgets at risk' },
  { id: 'data', label: 'Data', detail: 'Export every transaction' },
  { id: 'help', label: 'Help & feedback', detail: 'How it works, privacy, report a problem' },
] as const;

/** Screens without their own place in the bottom bar. Wide layouts list them in the sidebar. */
export default function MoreScreens({ onOpen }: MoreScreensProps) {
  return (
    <nav aria-label="More screens" className="mb-4 grid gap-3 sm:grid-cols-3 lg:hidden">
      {SCREENS.map(({ id, label, detail }) => (
        <button key={id} type="button" onClick={() => onOpen(id)} className="min-h-14 rounded-lg border border-[#353A42] bg-[#111317] p-4 text-left">
          <span className="block text-sm font-bold text-white">{label}</span>
          <span className="text-xs text-[#A3A8B0]">{detail}</span>
        </button>
      ))}
    </nav>
  );
}
