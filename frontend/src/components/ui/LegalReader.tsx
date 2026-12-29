import { useEffect, useRef } from 'react';
import { LEGAL_DOCUMENTS, legalDocumentAt } from '../../legal/documents';
import { OPERATOR } from '../../legal/operator';
import type { Block, LegalDocument, Provider } from '../../legal/types';
import { inPlace } from '../../utils/inPlace';
import { SUPPORT_EMAIL } from '../../utils/support';
import LegalLinks from './LegalLinks';
import NavIcon from './NavIcon';

const LINK = 'break-words text-[#4ADE80] underline';
const PANEL = 'rounded-xl border border-[#252930] bg-[#111317]';
type Open = (page: LegalDocument) => void;

function ProviderCard({ provider }: { provider: Provider }) {
  const facts = [
    ['Receives', provider.receives], ['Keeps', provider.stores],
    ['Where', provider.location], ['How long', provider.retention], ['Role', provider.role],
  ];
  return (
    <details className="group rounded-lg border border-[#252930] bg-[#0B0D10]">
      <summary className="flex min-h-14 list-none items-center gap-3 p-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-[#ECEAE4]">{provider.name}</span>
          <span className="block text-xs leading-5 text-[#A3A8B0]">{provider.purpose}</span>
        </span>
        <span aria-hidden="true" className="text-lg text-[#858B95] transition-transform group-open:rotate-90 motion-reduce:transition-none">&rsaquo;</span>
      </summary>
      <div className="border-t border-[#252930] p-4">
        <dl className="flex flex-col gap-3">
          {facts.map(([term, value]) => (
            <div key={term} className="sm:grid sm:grid-cols-[90px_minmax(0,1fr)] sm:gap-3">
              <dt className="text-xs uppercase tracking-[0.08em] text-[#858B95] sm:pt-0.5">{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <OutsideLink {...provider.policy} />
      </div>
    </details>
  );
}

function OutsideLink({ label, href }: { label: string; href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center gap-1 ${LINK}`}>
      {label}<span aria-hidden="true">&#8599;</span><span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

function BlockView({ block, onOpen }: { block: Block; onOpen?: Open }) {
  if (typeof block === 'string') return <p>{block}</p>;
  if ('list' in block) return <ul className="flex list-disc flex-col gap-2 pl-5 marker:text-[#4ADE80]">{block.list.map((item) => <li key={item}>{item}</li>)}</ul>;
  if ('providers' in block) return <div className="flex flex-col gap-2">{block.providers.map((provider) => <ProviderCard key={provider.name} provider={provider} />)}</div>;
  return (
    <ul className="flex flex-col">
      {block.links.map(({ label, href }) => {
        const target = legalDocumentAt(href);
        if (!target) return <li key={href}><OutsideLink label={label} href={href} /></li>;
        return <li key={href}><a href={href} onClick={inPlace(onOpen && (() => onOpen(target)))} className={`inline-flex min-h-11 items-center ${LINK}`}>{label}</a></li>;
      })}
    </ul>
  );
}

/** Scrolls without changing the address: a #part would add a history entry and close the reader. */
function Contents({ page }: { page: LegalDocument }) {
  const jump = (index: number) => {
    const heading = document.getElementById(`part-${index}`);
    heading?.focus({ preventScroll: true });
    heading?.scrollIntoView?.({ block: 'start' });
  };
  return (
    <ol className="flex flex-col">
      {page.sections.map(({ title }, index) => (
        <li key={title}><button type="button" onClick={() => jump(index)} className="min-h-11 w-full py-1 text-left text-xs leading-5 text-[#A3A8B0] hover:text-[#4ADE80] xl:min-h-8">{title}</button></li>
      ))}
    </ol>
  );
}

/** One policy, laid out for reading. Used inside the app, on the sign-in page and at /legal/... */
export default function LegalReader({ page, onOpen, onContact }: { page: LegalDocument; onOpen?: Open; onContact?: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const before = document.title;
    document.title = `${page.title} | Trakoria`;
    heading.current?.focus({ preventScroll: true });
    return () => { document.title = before; };
  }, [page]);

  return (
    <article className="text-sm leading-7 text-[#C9CCD1]">
      <header className={`${PANEL} p-5 md:p-8`}>
        <div className="flex items-start gap-4">
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-[#17251C] text-[#4ADE80]"><NavIcon name={page.icon} /></span>
          <div className="min-w-0">
            <h1 ref={heading} tabIndex={-1} className="text-2xl font-black leading-8 text-[#ECEAE4] outline-none">{page.title}</h1>
            <p className="mt-1 leading-6 text-[#A3A8B0]">{page.summary}</p>
          </div>
        </div>
        <p className="mt-4 text-xs leading-5 text-[#A3A8B0]">Last updated {page.updated}. Operated by {OPERATOR}.</p>
        <h2 className="mt-6 text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">Key points</h2>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {page.highlights.map(({ title, text }) => (
            <li key={title} className="rounded-lg border border-[#252930] bg-[#0B0D10] p-4">
              <strong className="block text-[#ECEAE4]">{title}</strong>
              <span className="block text-xs leading-5 text-[#A3A8B0]">{text}</span>
            </li>
          ))}
        </ul>
      </header>

      <div className="mt-4 grid items-start gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="On this page" className={`${PANEL} sticky top-14 hidden max-h-[calc(100vh-4.5rem)] overflow-y-auto p-5 xl:block`}>
          <p className="mb-2 text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">On this page</p>
          <Contents page={page} />
        </nav>
        <details className={`${PANEL} px-5 py-2 xl:hidden`}>
          <summary className="flex min-h-11 items-center text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">On this page</summary>
          <Contents page={page} />
        </details>
        <div className={`${PANEL} min-w-0 divide-y divide-[#252930] px-5 md:px-8`}>
          {page.sections.map(({ title, body }, index) => (
            <section key={title} className="flex max-w-[75ch] flex-col gap-3 py-6">
              <h2 id={`part-${index}`} tabIndex={-1} className="scroll-mt-16 text-base font-bold text-[#ECEAE4] outline-none">{title}</h2>
              {body.map((block, position) => <BlockView key={position} block={block} onOpen={onOpen} />)}
            </section>
          ))}
        </div>
      </div>

      <footer className={`${PANEL} mt-4 p-5 md:p-8`}>
        <p>
          Something unclear?{' '}
          {onContact
            ? <button type="button" onClick={onContact} className={`min-h-11 ${LINK}`}>Contact support</button>
            : <a href={`mailto:${SUPPORT_EMAIL}`} className={`inline-flex min-h-11 items-center ${LINK}`}>{SUPPORT_EMAIL}</a>}
        </p>
        {LEGAL_DOCUMENTS.length > 1 && (
          <nav aria-label="Policies" className="mt-3"><LegalLinks onOpen={onOpen} except={page} /></nav>
        )}
      </footer>
    </article>
  );
}
