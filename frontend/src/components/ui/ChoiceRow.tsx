import { inPlace } from '../../utils/inPlace';
import NavIcon, { type NavIconName } from './NavIcon';

type ChoiceRowProps = { icon: NavIconName; title: string; detail: string; href?: string; onOpen?: () => void };

/** A real link when it has an address, so "open in new tab" still works for those who want it. */
export default function ChoiceRow({ icon, title, detail, href, onOpen }: ChoiceRowProps) {
  const body = (
    <>
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-md bg-[#17251C] text-[#4ADE80]"><NavIcon name={icon} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-[#ECEAE4]">{title}</span>
        <span className="mt-0.5 block text-xs leading-5 text-[#A3A8B0]">{detail}</span>
      </span>
      <span aria-hidden="true" className="text-[#858B95] group-hover:text-[#4ADE80]">&rsaquo;</span>
    </>
  );
  const look = 'group flex h-full w-full items-center gap-3 rounded-lg border border-[#353A42] bg-[#0B0D10] p-3 text-left hover:border-[#4ADE80]';
  if (!href) return <button type="button" onClick={onOpen} className={look}>{body}</button>;
  return <a href={href} onClick={inPlace(onOpen)} className={look}>{body}</a>;
}
