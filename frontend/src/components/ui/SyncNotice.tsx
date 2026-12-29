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
      <div role="status" className="mt-5 rounded-md border border-notice-line bg-notice-tint p-3 text-xs text-notice">
        Reconnecting to the server. This can take up to a minute.
        {showingData && ' The figures below may be out of date.'}
      </div>
    );
  }
  if (!error) return null;
  return (
    <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-line bg-danger-tint p-3 text-xs text-danger">
      <span>
        {error}
        {showingData && ' These are the last figures we loaded and may be out of date.'}
      </span>
      <button type="button" onClick={onRetry} className="rounded-md border border-danger px-3 py-2 font-bold uppercase tracking-[0.12em]">Try again</button>
    </div>
  );
}
