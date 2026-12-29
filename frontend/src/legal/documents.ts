import { dpdpNotice } from './dpdpNotice';
import { privacyPolicy } from './privacyPolicy';
import { securityOverview } from './securityOverview';
import { termsOfUse } from './termsOfUse';
import type { LegalDocument } from './types';

export const LEGAL_DOCUMENTS: readonly LegalDocument[] = [privacyPolicy, dpdpNotice, termsOfUse, securityOverview];

export function legalDocumentAt(pathname: string): LegalDocument | undefined {
  const path = pathname.replace(/\/+$/, '');
  return LEGAL_DOCUMENTS.find((document) => document.path === path);
}
