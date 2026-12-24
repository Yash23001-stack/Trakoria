interface SyncNoticeProps {
  error: string | null;
  reconnecting: boolean;
  /** Figures for the viewed month are on screen, possibly from an earlier load. */
  showingData: boolean;
  onRetry: () => void;
}

/** Says when the figures on screen may be out of date, without removing them. */
export default function SyncNotice({ error, reconnecting, showingData, onRetry }: SyncNoticeProps) {
  if (reconnecting) {
    return (
      <div role="status" className="mt-5 rounded-md border border-[#5A4A20] bg-[#1A160E] p-3 text-xs text-[#F5C451]">
        Reconnecting to the server. This can take up to a minute.
        {showingData && ' The figures below may be out of date.'}
      </div>
    );
  }
  if (!error) return null;
  return (
    <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#5A2320] bg-[#1A0F0E] p-3 text-xs text-[#FF7A6B]">
      <span>
        {error}
        {showingData && ' These are the last figures we loaded and may be out of date.'}
      </span>
      <button type="button" onClick={onRetry} className="rounded-md border border-[#FF7A6B] px-3 py-2 font-bold uppercase tracking-[0.12em]">Try again</button>
    </div>
  );
}
