import { SUPPORT_EMAIL } from '../utils/support';
import { LEGAL_UPDATED, OPERATOR } from './operator';
import type { LegalDocument } from './types';

export const securityOverview: LegalDocument = {
  path: '/legal/security',
  icon: 'shield',
  title: 'Security Overview',
  summary: 'What protects your data, and what does not exist yet',
  updated: LEGAL_UPDATED,
  highlights: [
    { title: 'Only your own records', text: 'Our server and the database check who is asking for every record.' },
    { title: 'Encrypted connections', text: 'The website, server and database are reached over HTTPS.' },
    { title: 'Not end-to-end encrypted', text: 'The operator could technically read entries.' },
    { title: 'No certificate or audit yet', text: 'No independent expert has checked Trakoria so far.' },
  ],
  sections: [
    { title: 'In place today', body: [{ list: [
      'Sign-in: Supabase handles passwords and Google sign-in. Your password goes straight to Supabase, which stores a hash of it; our own server never receives it.',
      'Server checks: our server checks your sign-in on every request for your data, and takes the account from it, never from what the browser claims.',
      'Separate accounts: database rules (Row Level Security) let each signed-in user reach only their own records. We test this with separate made-up users.',
      'Encrypted connections: the website, server and database are reached over HTTPS.',
      'Encrypted storage: Supabase states that it encrypts stored data. We rely on its statement.',
      'Browser protection: the site only loads its own scripts and may only contact the services it needs. Other sites cannot embed it.',
      'No stored copies: the server tells browsers not to keep your figures, and the offline page holds none.',
      'Secrets: private keys are kept in the hosting settings, not in the website or its published code.',
      'Errors and logs: error messages leave out internal details. Our own log messages leave out amounts, notes, emails and sign-in tokens.',
    ] }] },
    { title: 'What you should know', body: [{ list: [
      `Entries are not end-to-end encrypted. The operator, ${OPERATOR}, has administrator access to the database and could technically read them. Our providers run the systems that hold them.`,
      'Your session is kept in your browser. Anyone who can use your unlocked device can open your account, so log out on shared devices.',
      'The app runs on free hosting plans. The database has no automatic backups there; we make copies by hand.',
      'Trakoria has no security certification and has not had an independent security audit.',
      'No online service is immune to a breach.',
    ] }] },
    { title: 'Not available yet', body: [{ list: [
      'Deleting your account by yourself in the app. We do it by hand when you ask.',
      'Automatic backups.',
      'Automatic alerts when something goes wrong.',
      'An independent security review.',
    ] }] },
    { title: 'Who runs the systems', body: [
      'Cloudflare delivers the website, Vercel runs the server with Render as a backup, and Supabase runs sign-in and the database. The Privacy Policy lists what each one receives.',
      { links: [{ label: 'Privacy Policy', href: '/legal/privacy' }] },
    ] },
    { title: 'If something goes wrong', body: [
      'If we learn of a breach that affects your data, we will write to your account email address and tell you what happened, what it means for you and what you can do.',
      `To report a security problem, write to ${SUPPORT_EMAIL} with the subject "Security". Please give us time to fix it before you publish it, and do not open other people's data.`,
    ] },
  ],
};
