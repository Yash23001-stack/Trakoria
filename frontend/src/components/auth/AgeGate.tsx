import { useState, type FormEvent } from 'react';
import { useAuth } from '../../auth/useAuth';
import { LEGAL_DOCUMENTS } from '../../legal/documents';
import { SUPPORT_EMAIL } from '../../utils/support';
import AgeCheckbox from './AgeCheckbox';

/** Shown once to a new account that has not confirmed its age, mostly after a first Google sign-in. Nothing else opens before it. */
export default function AgeGate() {
  const { confirmAge, signOut, user } = useAuth();
  const [isAdult, setIsAdult] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isAdult) void run(confirmAge);
    else setError('Please confirm that you are at least 18 years old, or log out.');
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-void p-4 font-mono text-bright">
      <main className="w-full max-w-[26.5rem] border border-zinc-800 bg-card p-5 sm:p-8">
        <h1 className="text-xl font-bold">Before you start</h1>
        <p className="mt-3 text-sm leading-6 text-zinc-300">Trakoria is for people aged 18 or over. We ask this once and save your answer with your account{user?.email ? `, ${user.email}` : ''}.</p>
        <form onSubmit={submit} className="mt-4 flex flex-col gap-4" noValidate>
          <AgeCheckbox checked={isAdult} disabled={busy} onChange={(checked) => { setIsAdult(checked); setError(''); }} />
          {error && <div role="alert" className="text-xs leading-5 text-red-500">{error}</div>}
          <button type="submit" disabled={busy} className="min-h-12 bg-bright text-xs font-bold uppercase tracking-widest text-on-bright disabled:opacity-50">{busy ? 'Working...' : 'Continue'}</button>
          <button type="button" disabled={busy} onClick={() => void run(signOut)} className="min-h-11 border border-zinc-700 text-xs font-bold uppercase tracking-widest text-bright disabled:opacity-50">Log out</button>
        </form>
        <p className="mt-4 text-xs leading-5 text-zinc-400">Under 18? Please log out and write to {SUPPORT_EMAIL}, and we will delete this account.</p>
        <nav aria-label="Policies" className="mt-3 grid grid-cols-2 gap-x-3 border-t border-zinc-800 pt-1 text-xs">
          {LEGAL_DOCUMENTS.map(({ path, title }) => <a key={path} href={path} className="inline-flex min-h-11 items-center text-zinc-300 underline">{title}</a>)}
        </nav>
      </main>
    </div>
  );
}
