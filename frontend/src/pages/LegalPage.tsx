import LegalReader from '../components/ui/LegalReader';
import PublicPage from '../layouts/PublicPage';
import type { LegalDocument } from '../legal/types';

/** A policy at its own address. */
export default function LegalPage({ document: page }: { document: LegalDocument }) {
  return <PublicPage><LegalReader page={page} /></PublicPage>;
}
