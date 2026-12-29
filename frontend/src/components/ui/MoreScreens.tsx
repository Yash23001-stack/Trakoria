import NewBadge from './NewBadge';

interface MoreScreensProps {
  /** The preview has no account to export. */
  preview: boolean;
  /** Marks Help when this version has unread release notes. */
  newRelease: boolean;
  onOpen: (screen: 'insights' | 'data' | 'help') => void;
}

const SCREENS = [
  { id: 'insights', label: 'Insights', detail: 'Top category and budgets at risk' },
  { id: 'data', label: 'Data', detail: 'Export every transaction' },
  { id: 'help', label: 'Help & feedback', detail: 'How it works, privacy, report a problem' },
] as const;

/** Screens without their own place in the bottom bar. Wide layouts list them in the sidebar. */
export default function MoreScreens({ preview, newRelease, onOpen }: MoreScreensProps) {
  return (
    <nav aria-label="More screens" className="mb-4 grid gap-3 sm:grid-cols-3 lg:hidden">
      {SCREENS.filter(({ id }) => !(preview && id === 'data')).map(({ id, label, detail }) => (
        <button key={id} type="button" onClick={() => onOpen(id)} className="min-h-14 rounded-lg border border-line-strong bg-panel p-4 text-left">
          <span className="block text-sm font-bold text-bright">{label}{id === 'help' && newRelease && <NewBadge />}</span>
          <span className="text-xs text-muted">{detail}</span>
        </button>
      ))}
    </nav>
  );
}
