import { LEGAL_DOCUMENTS } from '../../legal/documents';
import type { LegalDocument } from '../../legal/types';
import ChoiceRow from './ChoiceRow';

/** The policies. `onOpen` shows one inside the app; without it the link opens its own page. */
export default function LegalLinks({ onOpen, except }: { onOpen?: (page: LegalDocument) => void; except?: LegalDocument }) {
  return (
    <ul className="grid gap-2 sm:grid-cols-2">
      {LEGAL_DOCUMENTS.filter((page) => page !== except).map((page) => (
        <li key={page.path}><ChoiceRow icon={page.icon} title={page.title} detail={page.summary} href={page.path} onOpen={onOpen && (() => onOpen(page))} /></li>
      ))}
    </ul>
  );
}
