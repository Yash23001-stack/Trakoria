import { SUPPORT_EMAIL } from '../utils/support';
import { LEGAL_UPDATED, OPERATOR } from './operator';
import type { LegalDocument } from './types';

export const dpdpNotice: LegalDocument = {
  path: '/legal/dpdp-notice',
  icon: 'person',
  title: 'DPDP Notice',
  summary: 'Your data rights under Indian law, and how to use them',
  updated: LEGAL_UPDATED,
  highlights: [
    { title: 'What we use', text: 'Your sign-in details, the entries you add, technical data and support requests.' },
    { title: 'What you can ask for', text: 'A summary, a correction, deletion, or an answer to a complaint. You can ask today.' },
    { title: 'You can change your mind', text: 'Stop at any time and ask us to delete your account.' },
    { title: 'The law starts in steps', text: 'The main rights and duties are scheduled for 13 May 2027.' },
  ],
  sections: [
    { title: 'About this notice', body: [
      'This notice is about India\'s Digital Personal Data Protection Act, 2023 (DPDP Act). It is separate from the Privacy Policy, which has the full details.',
      `Trakoria is operated by ${OPERATOR}, an individual, who decides why and how your data is used. "We" and "us" mean ${OPERATOR}.`,
    ] },
    { title: 'What we use, and what for', body: [{ list: [
      'Email address, password or Google profile: to sign you in and keep your account separate.',
      'Your confirmation that you are at least 18, and when you gave it: to keep Trakoria for adults.',
      'Amounts, categories, dates, notes and budgets you enter: to store them and show your totals, budgets and insights.',
      'IP address, browser details and sign-in times: to run and protect the service.',
      'Support requests and your contact email: to answer you.',
    ] }, 'Your data is stored in Australia and passes through other countries. The Privacy Policy lists every provider.'] },
    { title: 'Consent today', body: [
      'You decide what to enter, and you can use Trakoria without filling in notes or contacting support. We use what you give us only for the purposes above.',
      'We do not ask you to tick a consent box, and we do not treat reading this notice as consent to anything else. If we ever want to use your data for another purpose, we will ask separately, and saying no will not affect your account.',
    ] },
    { title: 'Changing your mind', body: [
      `You can stop at any time. Delete entries in the app, or email ${SUPPORT_EMAIL} from the address you sign in with and ask us to stop using your data and delete your account.`,
      'Without your account data and entries we cannot provide the app. Safety copies can remain for a time, as the Privacy Policy explains.',
    ] },
    { title: 'What you can ask for now', body: ['We offer these to everyone, without waiting for the DPDP Act to require them:', { list: [
      'a summary of the data we hold about you and who receives it;',
      'a correction or completion;',
      'deletion;',
      'an answer to a complaint.',
    ] }, `Email ${SUPPORT_EMAIL} with the subject "Privacy", from the address you sign in with. We handle requests by hand and reply by email.`] },
    { title: 'What the law says, and from when', body: [{ list: [
      'In force since November 2025: the definitions and the rules for setting up the Data Protection Board of India.',
      'In force since 13 November 2026: registration of consent managers. Trakoria is not one and does not use one.',
      'Scheduled for 13 May 2027: the main duties of services like ours and your rights to notice, access, correction, deletion, complaint handling and naming someone to act for you. The Government can change this date.',
      'Until then, older rules on sensitive data under the Information Technology Act, 2000 can apply to businesses, for example to passwords and payment card details.',
    ] },
    'Once they apply, the DPDP Rules also require some data and logs to be kept for at least one year, even after an account is deleted. We will explain here how that changes deletion.',
    { links: [
      { label: 'Government press release on the dates, 14 November 2026', href: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2336151' },
      { label: 'DPDP Rules, 2025 and official timeline', href: 'https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa' },
    ] }] },
    { title: 'Complaints', body: [
      `${OPERATOR} handles privacy questions and complaints. Write to us first: ${SUPPORT_EMAIL}.`,
      'Once the main provisions are in force, you can complain to the Data Protection Board of India if our answer does not settle it.',
      { links: [{ label: 'Data Protection Board of India', href: 'https://dpbi.gov.in' }] },
    ] },
    { title: 'Children', body: [
      'The DPDP Act calls everyone under 18 a child. Once its main provisions apply, a service needs a parent\'s verifiable consent before it uses a child\'s data.',
      'The Act does not set a minimum age of 18 for every service. Trakoria has chosen to be for adults only: do not create an account or send us personal data if you are under 18.',
    ] },
    { title: 'Language', body: ['This notice is available in English. Once the main provisions apply, the DPDP Act gives you the option to read it in English or in a language listed in the Eighth Schedule to the Constitution.'] },
    { title: 'Full details', body: [{ links: [{ label: 'Privacy Policy', href: '/legal/privacy' }] }] },
  ],
};
