import { useState } from 'react';

const STORAGE_KEY = 'trakoria_first_steps_hidden';

function loadHidden(): boolean {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

/** Shown until the account has a budget or the user hides it. */
export default function FirstSteps({ hasEntries, onAdd, onOpen }: {
  hasEntries: boolean;
  onAdd: () => void;
  onOpen: (screen: 'budgets' | 'help') => void;
}) {
  const [hidden, setHidden] = useState(loadHidden);
  if (hidden) return null;
  const hide = () => {
    setHidden(true);
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch { /* Without storage it returns next time. */ }
  };
  const steps = [
    { title: 'Add something you spent today', detail: 'An amount and a category are enough.', action: 'Add entry', done: hasEntries, run: onAdd },
    { title: 'Set a monthly budget', detail: 'For one category, such as Food. You then see how much of it remains.', action: 'Set budget', done: false, run: () => onOpen('budgets') },
  ];
  return (
    <section aria-labelledby="first-steps" className="rounded-xl border border-[#1F5A35] bg-[#0E1611] p-5 md:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id="first-steps" className="text-lg font-bold text-[#ECEAE4]">Start with two steps</h2>
        <button type="button" onClick={hide} aria-label="Hide first steps" className="min-h-11 px-2 text-xs text-[#A3A8B0] hover:text-white">Hide</button>
      </div>
      <ol className="mt-3 flex flex-col gap-4">
        {steps.map(({ title, detail, action, done, run }, index) => (
          <li key={title} className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex min-w-0 flex-1 basis-52 items-start gap-3">
              <span aria-hidden="true" className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#4ADE80] text-xs font-bold ${done ? 'bg-[#4ADE80] text-[#06130A]' : 'text-[#4ADE80]'}`}>{done ? '✓' : index + 1}</span>
              <span>
                <span className="block text-sm font-bold text-[#ECEAE4]">{title}{done && <span className="sr-only"> (done)</span>}</span>
                <span className="text-xs text-[#A3A8B0]">{detail}</span>
              </span>
            </span>
            {!done && <button type="button" onClick={run} className="min-h-11 rounded-md bg-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#06130A]">{action}</button>}
          </li>
        ))}
      </ol>
      <p className="mt-4 text-xs text-[#A3A8B0]">After a few entries, Insights shows where your money goes.</p>
      <button type="button" onClick={() => onOpen('help')} className="min-h-11 text-xs text-[#4ADE80] underline">How Trakoria works</button>
    </section>
  );
}
