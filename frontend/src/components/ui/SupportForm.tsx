import { useRef, useState, type FormEvent } from 'react';
import { sendSupportRequest, type SupportOutcome } from '../../services/support';
import {
  MAX_DESCRIPTION, MAX_SUBJECT, SUPPORT_CATEGORIES, SUPPORT_EMAIL, SUPPORT_RETENTION, browserAndSystem, checkSupportRequest, supportText,
  type SupportCategory, type SupportErrors, type SupportRequest,
} from '../../utils/support';
import { APP_VERSION } from '../../utils/feedback';

const FIELD = 'mt-2 w-full rounded-md border border-[#353A42] bg-black p-3 text-sm normal-case tracking-normal text-white';
const LABEL = 'text-[10px] uppercase tracking-[0.14em] text-[#A3A8B0]';
const PLAIN_BUTTON = 'min-h-11 rounded-md border border-[#353A42] px-4 py-3 text-xs font-bold uppercase tracking-[0.12em] text-[#ECEAE4]';
const EMPTY: SupportRequest = { category: 'Bug Report', subject: '', description: '', email: '' };

const FAILURES: Record<Exclude<SupportOutcome, 'accepted'>, string> = {
  'too-soon': 'You sent a request less than a minute ago. Wait a minute, then try again.',
  limited: 'Too many requests were sent from your network. Try again in about an hour, or email us.',
  rejected: 'Your request was not sent. Your words are still here: email us instead, or try again later.',
  unconfirmed: "We couldn't confirm whether your request arrived. Your words are still here.",
};

function FieldError({ id, text }: { id: string; text?: string }) {
  return text ? <span id={id} role="alert" className="mt-1 block text-xs normal-case tracking-normal text-[#FF7A6B]">{text}</span> : null;
}

/** Sends a request to Trakoria support. Only offered when the provider is configured. */
export default function SupportForm({ accountEmail }: { accountEmail?: string }) {
  const [request, setRequest] = useState<SupportRequest>(EMPTY);
  const [errors, setErrors] = useState<SupportErrors>({});
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SupportOutcome | 'offline' | null>(null);
  const [copied, setCopied] = useState('');
  // Set at once, unlike state: a double tap arrives before the next render.
  const sending = useRef(false);
  const change = (part: Partial<SupportRequest>) => setRequest((current) => ({ ...current, ...part }));

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (sending.current) return;
    const found = checkSupportRequest(request);
    setErrors(found);
    setOutcome(null);
    setCopied('');
    if (Object.keys(found).length > 0) return;
    if (!navigator.onLine) {
      setOutcome('offline');
      return;
    }
    sending.current = true;
    setBusy(true);
    try {
      const result = await sendSupportRequest(request);
      setOutcome(result);
      if (result === 'accepted') setRequest(EMPTY);
    } catch {
      setOutcome('rejected');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(supportText(request));
      setCopied('Copied.');
    } catch {
      setCopied('Copying is blocked here. Select your text and copy it.');
    }
  };

  if (outcome === 'accepted') {
    return (
      <div>
        <p role="status" className="text-sm text-[#4ADE80]">Your request was sent to Trakoria support.</p>
        <p className="mt-2 text-xs text-[#A3A8B0]">We reply only if you gave a contact email.</p>
        <button type="button" onClick={() => setOutcome(null)} className={`mt-4 ${PLAIN_BUTTON}`}>Send another</button>
      </div>
    );
  }

  const { browser, system } = browserAndSystem();
  return (
    <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-4">
      <p className="rounded-md border border-[#5A4718] bg-[#1C180E] p-3 text-xs text-[#F2B544]">
        Please don't include passwords, bank details, transaction information or other sensitive financial data in your support request.
      </p>
      <fieldset disabled={busy} className="flex min-w-0 flex-col gap-4">
        <label className={LABEL}>Category
          <select value={request.category} onChange={(event) => change({ category: event.target.value as SupportCategory })} className={`${FIELD} h-12 py-0`}>
            {SUPPORT_CATEGORIES.map((category) => <option key={category}>{category}</option>)}
          </select>
        </label>
        <label className={LABEL}>Subject
          <input value={request.subject} onChange={(event) => change({ subject: event.target.value })} maxLength={MAX_SUBJECT} aria-invalid={Boolean(errors.subject)} aria-describedby="support-subject-error" className={FIELD} />
          <FieldError id="support-subject-error" text={errors.subject} />
        </label>
        <label className={LABEL}>Description
          {/* No maxLength: pasted text would be cut off without a word. */}
          <textarea value={request.description} onChange={(event) => change({ description: event.target.value })} rows={5} aria-invalid={Boolean(errors.description)} aria-describedby="support-description-error" className={FIELD} />
          <span className="block text-right normal-case tracking-normal">{request.description.trim().length} / {MAX_DESCRIPTION}</span>
          <FieldError id="support-description-error" text={errors.description} />
        </label>
        <div>
          <label className={LABEL}>Contact email · optional
            <input type="email" autoComplete="email" value={request.email} onChange={(event) => change({ email: event.target.value })} aria-invalid={Boolean(errors.email)} aria-describedby="support-email-error" className={FIELD} />
            <FieldError id="support-email-error" text={errors.email} />
          </label>
          <p className="mt-1 text-xs text-[#A3A8B0]">
            Without it we cannot reply.{' '}
            {accountEmail && !request.email && <button type="button" onClick={() => change({ email: accountEmail })} className="min-h-11 text-[#4ADE80] underline">Use my account email</button>}
          </p>
        </div>
      </fieldset>
      <details className="rounded-md border border-[#353A42] px-3 py-1 text-xs text-[#A3A8B0]">
        <summary className="py-2">What is sent, and how</summary>
        <p className="pb-2">Your answers above, the time, app version {APP_VERSION}, {browser} and {system}. Nothing from your transactions, budgets or account is added.</p>
        <p className="pb-2">Web3Forms, a service run from India with servers in the United States and other countries, emails the request to {SUPPORT_EMAIL} and is set to delete its own copy after {SUPPORT_RETENTION}, which can take a few days longer. It may also record your IP address and browser.</p>
      </details>
      {outcome && (
        <div role="alert" className="text-xs text-[#FF7A6B]">
          {outcome === 'offline' ? "You're offline. Your words are still here; send them when you're connected." : FAILURES[outcome]}
          {(outcome === 'rejected' || outcome === 'limited' || outcome === 'unconfirmed') && (
            <span className="mt-3 flex flex-wrap items-center gap-3">
              <a href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(`Trakoria support: ${request.subject.trim()}`)}&body=${encodeURIComponent(supportText(request))}`} className={PLAIN_BUTTON}>Email support</a>
              <button type="button" onClick={() => void copy()} className={PLAIN_BUTTON}>Copy my request</button>
              <span role="status" className="text-[#A3A8B0]">{copied}</span>
            </span>
          )}
        </div>
      )}
      <button type="submit" disabled={busy} className="min-h-11 rounded-md bg-[#4ADE80] px-4 py-3 text-xs font-bold uppercase tracking-[0.12em] text-[#06130A] disabled:opacity-60">
        {busy ? 'Sending...' : 'Send request'}
      </button>
    </form>
  );
}
