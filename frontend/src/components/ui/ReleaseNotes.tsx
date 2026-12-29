import { useEffect, useRef } from 'react';
import { RELEASES, type Release } from '../../releases/releases';
import { dayLabel } from '../../utils/date';
import { APP_VERSION } from '../../utils/feedback';

const KINDS = [
  { key: 'new', label: 'New', look: 'border-accent-line bg-accent-tint text-accent' },
  { key: 'improved', label: 'Improved', look: 'border-line-strong bg-page text-ink' },
  { key: 'fixed', label: 'Fixed', look: 'border-warn-line bg-warn-tint text-warn' },
] as const;

function ReleaseCard({ release }: { release: Release }) {
  const { version, date } = release;
  const title = version ? `v${version}` : `Update of ${dayLabel(date ?? '')}`;
  return (
    <li>
      <article className="rounded-xl border border-line bg-panel p-4 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-lg font-black text-ink">{title}</h2>
          {version && date && <p className="text-xs text-muted">Released {dayLabel(date)}</p>}
        </div>
        {KINDS.map(({ key, label, look }) => release[key].length > 0 && (
          <section key={key} className="mt-5">
            <h3 className={`inline-block rounded-full border px-3 py-1 text-[11px] font-bold uppercase ${look}`}>{label}</h3>
            <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-sm leading-6 text-prose marker:text-accent">
              {release[key].map((change) => <li key={change}>{change}</li>)}
            </ul>
          </section>
        ))}
      </article>
    </li>
  );
}

/** Every release, newest first. Used in Help, on the sign-in page and at /whats-new. */
export default function ReleaseNotes() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const before = document.title;
    document.title = "What's new | Trakoria";
    heading.current?.focus({ preventScroll: true });
    return () => { document.title = before; };
  }, []);
  return (
    <div className="max-w-3xl">
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-black text-ink outline-none">What's new</h1>
      <p className="mt-1 text-sm leading-6 text-muted">You are using Trakoria {APP_VERSION}. Older updates had no version number and show their date.</p>
      <ol className="mt-5 flex flex-col gap-4">
        {RELEASES.map((release) => <ReleaseCard key={release.version ?? release.date} release={release} />)}
      </ol>
    </div>
  );
}
