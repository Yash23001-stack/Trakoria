import type { ReactNode } from 'react';
import { inPlace } from '../../utils/inPlace';
import NavIcon, { type NavIconName } from './NavIcon';

type ChoiceRowProps = { icon: NavIconName; title: string; detail: string; badge?: ReactNode; href?: string; onOpen?: () => void };

/** A real link when it has an address, so "open in new tab" still works for those who want it. */
export default function ChoiceRow({ icon, title, detail, badge, href, onOpen }: ChoiceRowProps) {
  const body = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-accent-wash text-accent"><NavIcon name={icon} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink">{title}{badge}</span>
        <span className="mt-0.5 block text-xs leading-5 text-muted">{detail}</span>
      </span>
      <span aria-hidden="true" className="text-faint group-hover:text-accent">&rsaquo;</span>
    </>
  );
  const look = 'group flex h-full w-full items-center gap-3 rounded-lg border border-line-strong bg-page p-3 text-left hover:border-accent';
  if (!href) return <button type="button" onClick={onOpen} className={look}>{body}</button>;
  return <a href={href} onClick={inPlace(onOpen)} className={look}>{body}</a>;
}
