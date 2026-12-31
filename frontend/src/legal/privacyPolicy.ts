import { SUPPORT_EMAIL } from '../utils/support';
import { LEGAL_UPDATED, OPERATOR } from './operator';
import { PROVIDERS } from './providers';
import type { LegalDocument } from './types';

export const privacyPolicy: LegalDocument = {
  path: '/legal/privacy',
  icon: 'eye',
  title: 'Privacy Policy',
  summary: 'What we collect, why, where it is and who handles it',
  updated: LEGAL_UPDATED,
  highlights: [
    { title: 'Never sold, no ads', text: 'We store what you enter so that you can track your money. We do not sell it, show ads or use tracking tools.' },
    { title: 'Stored outside India', text: 'Your data is stored in Australia and passes through other countries.' },
    { title: 'A server with weaker terms', text: 'Your entries pass through Vercel on a free plan. Its data protection agreement does not cover that plan. See "Who handles data for us".' },
    { title: 'Who can see it', text: 'Other users cannot see your entries. The operator manages the database and could technically read them.' },
    { title: 'You stay in charge', text: `Export your data in the app. To see, correct or delete it, email ${SUPPORT_EMAIL}.` },
  ],
  sections: [
    { title: 'Who is responsible', body: [
      'Trakoria is a personal finance tracking application that helps individuals record income and expenses, organise categories and manage budgets.',
      `It is operated by ${OPERATOR}, an individual, not a company. In this policy, "we" and "us" mean ${OPERATOR} as the operator of Trakoria.`,
      `Contact for everything about privacy: ${SUPPORT_EMAIL}.`,
    ] },
    { title: 'What we collect', body: [{ list: [
      'Account: your email address and, if you use one, a password. With Google sign-in we receive your email address, name, profile picture and Google account number instead of a password.',
      'Age: that you confirmed you are at least 18, and when. We ask this once for new accounts. We do not ask for your date of birth.',
      'Money records you enter: amounts, income or expense, categories, dates, notes and budgets.',
      'Technical data: IP address, browser details, sign-in times and requests to the app. Our providers record these to run and protect their services.',
      'Support: what you write to us, your contact email if you give one, app version, browser and system.',
    ] },
    'We never ask for bank account numbers, card numbers, bank passwords or PINs, and we never connect to your bank. Please do not type them into notes or support requests.'] },
    { title: 'Why we use it', body: [{ list: [
      'To sign you in and keep your account separate from others.',
      'To store your entries and work out totals, budgets and insights.',
      'To keep the service running, find faults and prevent misuse.',
      'To answer your requests.',
    ] }, 'We do not use your entries for advertising, profiling for others or training AI models. Vercel, which runs our server, has its own terms; see "Who handles data for us".'] },
    { title: 'What stays on your device', body: [{ list: [
      'Your sign-in session, until you log out.',
      'Your choice of light or dark, your currency and number format, whether you hid the first steps, and the last version whose changes you were shown.',
      'A short-lived security cookie that Cloudflare sets when your browser contacts Supabase. It tells people and bots apart.',
    ] }, 'Trakoria sets no advertising or analytics cookies.'] },
    { title: 'Who handles data for us', body: ['These are all the outside services that receive user data from Trakoria.', { providers: PROVIDERS }] },
    { title: 'Transfers outside India', body: [
      'Your account and entries are stored in Australia. Our application server is set to Singapore. Some providers also process data in the United States, Europe and other countries. The laws there can differ from Indian law.',
    ] },
    { title: 'How long we keep it', body: [{ list: [
      'Account and entries: as long as your account exists. An entry or budget you delete is removed from the live database at once.',
      'Unused accounts: we do not delete accounts automatically. An unused account stays until you ask us to delete it.',
      'Safety copies of the database: we make them by hand to recover from a loss. They contain email addresses, password hashes and entries, and can still hold data that was deleted later. There is no fixed period; they stay until we delete them.',
      'Support emails: there is no fixed period. They stay in our inbox until we delete them, and you can ask us to delete yours.',
      'Provider logs: see each provider above.',
    ] }] },
    { title: 'How we protect it', body: [
      'Connections are encrypted, and the database checks who owns each record. No service can promise complete security. The Security Overview explains what is in place and what is not.',
      { links: [{ label: 'Security Overview', href: '/legal/security' }] },
    ] },
    { title: 'Your choices and requests', body: [{ list: [
      'See or copy: Data in the app exports all your transactions as CSV, and transactions and budgets as JSON. Ask us for anything else we hold.',
      'Correct: change entries and budgets in the app. Ask us about account details.',
      'Delete: remove entries and budgets in the app, or ask us to delete your account.',
      'Object or withdraw: stop using the app and ask for deletion. You can also stop Google sign-in in your Google account; this alone does not delete what we hold.',
    ] }, `Email ${SUPPORT_EMAIL} from the address you sign in with, so we can check that the account is yours. We handle requests by hand and reply by email.`] },
    { title: 'Deleting your account', body: [
      'There is no delete button in the app. We delete the account by hand when you ask. This removes your account, entries, budgets and categories from the live database and cannot be undone, so export your data first.',
      'Safety copies and support emails are separate and can remain as described above.',
    ] },
    { title: 'Children', body: [
      'Trakoria is for adults. You must be at least 18 years old to use it. If you are under 18, do not create an account or send us personal data.',
      'We ask new users to confirm their age and save that answer with the account, but we do not check documents or ask for a date of birth. Accounts from before 29 December 2026 were not asked.',
      `If you believe that a child has an account, write to ${SUPPORT_EMAIL} so that we can look into it and delete the account.`,
    ] },
    { title: 'Complaints', body: [
      `${OPERATOR} handles privacy questions and complaints. Write to ${SUPPORT_EMAIL} with the subject "Privacy".`,
      'The DPDP Notice explains your rights under Indian data protection law and from when they apply.',
      { links: [{ label: 'DPDP Notice', href: '/legal/dpdp-notice' }] },
    ] },
    { title: 'Changes', body: ['We change the date at the top when this policy changes. We announce important changes in the app or by email before they apply, such as a new purpose or a new provider that receives your entries.'] },
  ],
};
