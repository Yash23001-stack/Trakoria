import { SUPPORT_EMAIL } from '../utils/support';
import { LEGAL_UPDATED, OPERATOR } from './operator';
import type { LegalDocument } from './types';

export const termsOfUse: LegalDocument = {
  path: '/legal/terms',
  icon: 'document',
  title: 'Terms of Use',
  summary: 'What you can expect from Trakoria, and what we ask of you',
  updated: LEGAL_UPDATED,
  highlights: [
    { title: 'For adults', text: 'You must be at least 18 years old to use Trakoria.' },
    { title: 'Not a bank or adviser', text: 'Trakoria does not move money or give financial, tax or investment advice.' },
    { title: 'Your records stay yours', text: 'We use them only to provide the service.' },
    { title: 'Keep your own copy', text: 'The service can be interrupted and data could be lost. Export your data regularly.' },
  ],
  sections: [
    { title: 'About Trakoria', body: [
      'Trakoria is a personal finance tracking application that helps individuals record income and expenses, organise categories and manage budgets. It is currently free to use.',
      `It is operated by ${OPERATOR}, an individual, not a company. In these terms, "we" and "us" mean ${OPERATOR} as the operator of Trakoria.`,
      'Trakoria is not a bank, does not move money and does not give financial, tax or investment advice.',
    ] },
    { title: 'Who can use it', body: [
      'You must be at least 18 years old. Trakoria is not intended for children. Do not create an account or send us personal data if you are under 18.',
      'We can close an account if we learn that its user is under 18.',
    ] },
    { title: 'Your account', body: [{ list: [
      'Use your own email address and keep your password and devices safe.',
      'You are responsible for what is done with your account, unless it was caused by our fault.',
      `Tell us at ${SUPPORT_EMAIL} if you think someone else used it.`,
    ] }] },
    { title: 'Fair use', body: ['Please do not:', { list: [
      'use Trakoria for anything unlawful;',
      'try to reach other people\'s data, or break or overload the service;',
      'enter other people\'s personal data without their permission;',
      'store bank passwords, card numbers or PINs in it.',
    ] }] },
    { title: 'Your records', body: [
      'Your entries stay yours. We use them only to provide the service, as the Privacy Policy describes.',
      'Totals and budgets depend on what you enter. Check them before you rely on them, for example for taxes or a loan.',
      { links: [{ label: 'Privacy Policy', href: '/legal/privacy' }] },
    ] },
    { title: 'Availability and backups', body: [
      'Trakoria can be slow, unavailable or changed, and data could be lost. The first opening after a quiet period can take up to a minute. We do not promise a certain availability or that lost entries can be restored.',
      'Export your data regularly from the Data screen and keep your own copy. An export cannot be loaded back into Trakoria.',
    ] },
    { title: 'Our responsibility', body: [
      'As far as the law allows, we provide Trakoria as it is, and are not responsible for losses caused by wrong entries, lost data, interruptions or decisions based on its figures.',
      'Nothing here limits rights you have by law or responsibility that the law does not allow us to limit.',
    ] },
    { title: 'Pausing or ending an account', body: [
      'You can stop at any time and ask us to delete your account.',
      'We can pause or close an account that breaks these terms or endangers the service. Where we reasonably can, we tell you first and give you time to export your data.',
      'If we stop offering Trakoria, we will announce it beforehand so that you can export your data.',
    ] },
    { title: 'Changes', body: ['The app and these terms can change. We change the date at the top and announce important changes in the app or by email before they apply.'] },
    { title: 'Questions and disputes', body: [
      `Write to ${SUPPORT_EMAIL} first; we will try to solve it with you.`,
      'These terms do not take away your right to go to a court or authority that is responsible under the law that applies to you.',
    ] },
  ],
};
