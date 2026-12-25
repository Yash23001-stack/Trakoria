import { useState, type KeyboardEvent } from 'react';
import type { TransactionType } from '../../types/transaction';
import { MAX_CATEGORY_NAME, useCategoryStore } from '../../utils/categories';

/** "+ New" that opens a small field. Lives inside other forms, so it never submits them. */
export default function NewCategory({ type, onAdded }: { type: TransactionType; onAdded?: (name: string) => void }) {
  const { add, editable } = useCategoryStore();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (!editable) return null;

  const close = () => {
    setOpen(false);
    setName('');
    setError('');
  };
  const submit = async () => {
    if (busy) return;
    if (!name.trim()) {
      setError('Enter a name.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const added = await add(name, type);
      close();
      onAdded?.(added);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Unable to add this category.');
    } finally {
      setBusy(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      void submit();
    } else if (event.key === 'Escape') {
      event.preventDefault(); // closes this field, not the dialog around it
      close();
    }
  };

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="rounded-full border border-dashed border-[#4ADE80] px-3 py-2 text-[11px] uppercase tracking-[0.1em] text-[#4ADE80]">+ New</button>
    );
  }
  return (
    <div className="w-full">
      <div className="flex flex-wrap gap-2">
        <input
          value={name} onChange={(event) => setName(event.target.value)} onKeyDown={onKeyDown} maxLength={MAX_CATEGORY_NAME} autoFocus
          aria-label={`New ${type} category`} placeholder="Gym, gifts, school fees..."
          className="h-11 min-w-0 basis-full rounded-md sm:flex-1 sm:basis-0 border border-[#353A42] bg-black px-3 text-sm text-white"
        />
        <button type="button" onClick={() => void submit()} disabled={busy} className="h-11 rounded-md border border-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#4ADE80] disabled:opacity-60">{busy ? 'Adding...' : 'Add category'}</button>
        <button type="button" onClick={close} disabled={busy} className="h-11 rounded-md border border-[#353A42] px-3 text-xs uppercase tracking-[0.12em] text-[#A3A8B0]">Close</button>
      </div>
      {error && <div role="alert" className="mt-2 text-xs text-[#FF7A6B]">{error}</div>}
    </div>
  );
}
