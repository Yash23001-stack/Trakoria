import { useState } from 'react';
import { FEEDBACK_EMAIL, FEEDBACK_KINDS, feedbackText, type FeedbackKind } from '../../utils/feedback';

const FIELD = 'mt-2 w-full rounded-md border border-[#353A42] bg-black p-3 text-sm normal-case tracking-normal text-white';
const LABEL = 'text-[10px] uppercase tracking-[0.14em] text-[#A3A8B0]';
const BUTTON = 'min-h-11 rounded-md px-4 py-3 text-xs font-bold uppercase tracking-[0.12em]';

/** Prepares a report and hands it to an app the tester chooses. */
export default function FeedbackForm() {
  const [kind, setKind] = useState<FeedbackKind>('problem');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const questions = FEEDBACK_KINDS.find(({ value }) => value === kind) ?? FEEDBACK_KINDS[0];
  const report = feedbackText(kind, first, second);

  const ready = () => {
    setStatus('');
    setError('');
    if (first.trim() || second.trim()) return true;
    setError('Write a few words first.');
    return false;
  };
  const copy = async () => {
    if (!ready()) return;
    try {
      await navigator.clipboard.writeText(report);
      setStatus('Copied. Paste it in a message to the person who invited you.');
    } catch {
      setError('Copying is blocked here. Open "See exactly what is sent", then select and copy the text.');
    }
  };
  const share = async () => {
    if (!ready()) return;
    try {
      await navigator.share({ title: 'Trakoria beta feedback', text: report });
      setStatus('Thank you. Your words stay here until you leave this screen.');
    } catch (failure) {
      // Closing the share sheet is a choice, not a fault.
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) await copy();
    }
  };
  const canShare = typeof navigator.share === 'function';

  return (
    <div className="flex flex-col gap-4">
      <label className={LABEL}>What is it about?
        <select value={kind} onChange={(event) => setKind(event.target.value as FeedbackKind)} className={`${FIELD} h-12 py-0`}>
          {FEEDBACK_KINDS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className={LABEL}>{questions.first}
        <textarea value={first} onChange={(event) => setFirst(event.target.value)} rows={3} maxLength={1500} className={FIELD} />
      </label>
      <label className={LABEL}>{questions.second}
        <textarea value={second} onChange={(event) => setSecond(event.target.value)} rows={3} maxLength={1500} className={FIELD} />
      </label>
      <p className="text-xs text-[#F2B544]">Please leave out passwords, account numbers and real amounts.</p>
      <details className="rounded-md border border-[#353A42] px-3 py-1 text-xs text-[#A3A8B0]">
        <summary className="py-2">See exactly what is sent</summary>
        <pre className="mt-3 whitespace-pre-wrap break-words font-mono text-[#ECEAE4]">{report}</pre>
      </details>
      {error && <div role="alert" className="text-xs text-[#FF7A6B]">{error}</div>}
      <div role="status" className="text-xs text-[#4ADE80]">{status}</div>
      <div className="flex flex-wrap gap-3">
        {canShare && <button type="button" onClick={() => void share()} className={`${BUTTON} bg-[#4ADE80] text-[#06130A]`}>Share feedback</button>}
        <button type="button" onClick={() => void copy()} className={`${BUTTON} ${canShare ? 'border border-[#353A42] text-[#ECEAE4]' : 'bg-[#4ADE80] text-[#06130A]'}`}>Copy feedback</button>
        {FEEDBACK_EMAIL && (
          <a
            href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Trakoria beta feedback')}&body=${encodeURIComponent(report)}`}
            onClick={(event) => { if (!ready()) event.preventDefault(); }} className={`${BUTTON} border border-[#353A42] text-[#ECEAE4]`}
          >
            Email feedback
          </a>
        )}
      </div>
    </div>
  );
}
