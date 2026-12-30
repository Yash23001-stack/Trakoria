import { DELETE_BUTTON } from '../../utils/styles';

interface EntryFailureNoticeProps {
  message: string | null;
  onDismiss: () => void;
}

/** A save that failed after its form was closed. Stays until dismissed: the entry may be missing. */
export default function EntryFailureNotice({ message, onDismiss }: EntryFailureNoticeProps) {
  if (!message) return null;
  return (
    <div role="alert" className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-md border border-danger-line bg-danger-tint p-3 text-xs text-danger">
      <span>{message}</span>
      <button type="button" onClick={onDismiss} className={DELETE_BUTTON}>Dismiss</button>
    </div>
  );
}
