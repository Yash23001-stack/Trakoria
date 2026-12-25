interface EntryFailureNoticeProps {
  message: string | null;
  onDismiss: () => void;
}

/** A save that failed after its form was closed. Stays until dismissed: the entry may be missing. */
export default function EntryFailureNotice({ message, onDismiss }: EntryFailureNoticeProps) {
  if (!message) return null;
  return (
    <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-[#5A2320] bg-[#1A0F0E] p-3 text-xs text-[#FF7A6B]">
      <span>{message}</span>
      <button type="button" onClick={onDismiss} className="rounded-md border border-[#FF7A6B] px-3 py-2 font-bold uppercase tracking-[0.12em]">Dismiss</button>
    </div>
  );
}
