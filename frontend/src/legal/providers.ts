import { SUPPORT_RETENTION } from '../utils/support';
import type { Provider } from './types';

/**
 * Every outside service that receives user data, checked against the code, the live site
 * and the providers' own pages. Evidence and open points: docs/PRIVACY_AND_DATA_FLOWS.md.
 * Adding a service to the app means adding it here first.
 */
export const PROVIDERS: readonly Provider[] = [
  {
    name: 'Supabase (sign-in and database)',
    purpose: 'Signs you in and stores your account and entries.',
    receives: 'Email address, password, Google profile if you use Google, entries, budgets, categories, IP address and browser details.',
    stores: 'Yes. This is where your account and entries live. The password is stored as a hash, not as readable text.',
    location: 'Our database is in Sydney, Australia. Supabase says its own business data is mainly hosted in the United States.',
    retention: 'Account and entries: until you or we delete them. Supabase says its service logs on our plan are kept for 1 day.',
    role: 'Processor, according to its data processing terms.',
    policy: { label: 'Supabase privacy policy', href: 'https://supabase.com/privacy' },
  },
  {
    name: 'Vercel (application server)',
    purpose: 'Runs the program that checks your sign-in and calculates your figures.',
    receives: 'Everything you view or save passes through it, with your sign-in token, IP address and browser details.',
    stores: 'No entries. Its logs can hold technical details such as the time, the address requested and the browser. It also collects IP addresses and the city and country they suggest. Our own log messages leave out amounts, notes and emails.',
    location: 'Our server is set to Singapore. Vercel is a United States company and also processes data there.',
    retention: 'Vercel says logs on our plan are kept for 1 hour. It states no fixed period for other traffic data.',
    role: 'Its data processing terms cover only its paid plans, not the free plan we use, so its general terms apply. They let Vercel use content on its service to improve its services. We have switched off its option to use content for training AI models.',
    policy: { label: 'Vercel privacy notice', href: 'https://vercel.com/legal/privacy-notice' },
  },
  {
    name: 'Render (backup server)',
    purpose: 'Runs the same program when we do not use Vercel, for example after a fault there.',
    receives: 'While it is in use: everything you view or save passes through it, with your sign-in token and IP address.',
    stores: 'No entries. Its logs can hold technical details such as the time, the address requested and an IP address. Our own log messages leave out amounts, notes and emails.',
    location: 'Our server is set to Singapore. Render is a United States company and also processes data there.',
    retention: 'Render says logs on our plan are kept for 7 days.',
    role: 'Processor, according to its data processing terms.',
    policy: { label: 'Render privacy policy', href: 'https://render.com/privacy' },
  },
  {
    name: 'Cloudflare (website)',
    purpose: 'Delivers the Trakoria website. Supabase and Render also use Cloudflare for their own traffic.',
    receives: 'IP address, browser details and the pages requested. Your browser can also send it reports about failed connections.',
    stores: 'Technical traffic data. We do not store your entries there.',
    location: 'A worldwide network. Cloudflare says it stores data mainly in the United States and the European Economic Area.',
    retention: 'Cloudflare does not state one fixed period.',
    role: 'Processor for website traffic, and responsible itself for some data, according to its terms.',
    policy: { label: 'Cloudflare privacy policy', href: 'https://www.cloudflare.com/privacypolicy/' },
  },
  {
    name: 'Google (only if you choose Continue with Google)',
    purpose: 'Confirms who you are, so you need no Trakoria password.',
    receives: 'The fact that you sign in to Trakoria. It gives us your email address, name, profile picture and Google account number.',
    stores: 'Google keeps its own records. It does not receive your entries.',
    location: 'Worldwide, according to Google.',
    retention: 'Set by Google.',
    role: 'Independent service with its own terms.',
    policy: { label: 'Google privacy policy', href: 'https://policies.google.com/privacy' },
  },
  {
    name: 'Web3Forms (support form)',
    purpose: 'Emails your support request to us.',
    receives: 'What you type in the support form, app version, browser and system. It may also record your IP address.',
    stores: 'Yes, a copy of the request. To stop spam, it says it may pass your IP address and email address to the services CleanTalk and Akismet.',
    location: 'Run from India, with servers in the United States and providers in other countries.',
    retention: `Set to ${SUPPORT_RETENTION}. Deletion can take a few days longer. Requests marked as spam are kept for 30 days.`,
    role: 'Processor, according to its privacy policy.',
    policy: { label: 'Web3Forms privacy policy', href: 'https://web3forms.com/privacy' },
  },
  {
    name: 'Google Gmail (support inbox)',
    purpose: 'Receives your support requests and emails, so we can answer.',
    receives: 'What you write to us and your email address.',
    stores: 'Yes, in our inbox.',
    location: 'Worldwide, according to Google.',
    retention: 'No fixed period. Until we delete it; you can ask us to.',
    role: 'Independent service with its own terms.',
    policy: { label: 'Google privacy policy for Gmail', href: 'https://policies.google.com/privacy' },
  },
];
