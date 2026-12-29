/**
 * The public pages that search engines may list, and what they and link previews show.
 * vite.config.js uses this file to write one HTML file per page, robots.txt and sitemap.xml.
 * Never add a page that needs an account.
 */

/** The live address, without a slash at the end. Change it here only when the site moves. */
export const SITE_ORIGIN = 'https://trakoria.pages.dev';

export type PublicPage = {
  path: string;
  title: string;
  description: string;
};

/** Also shown on the sign-in page: structured data must repeat what visitors can read. */
export const ABOUT_TITLE = 'Personal expense and budget tracker';
export const ABOUT_TEXT = 'Record income and expenses, set budgets and see where your money goes. No ads, your entries are never sold, and you can export them. Currently free to use.';

const HOME: PublicPage = {
  path: '/',
  title: 'Trakoria | Track Money. Own Your Data.',
  description: 'Trakoria is a personal expense and budget tracker. Record income and expenses, set budgets and see where your money goes, without ads or sold data.',
};

export const PREVIEW_PAGE: PublicPage = {
  path: '/preview',
  title: 'Preview with Sample Data | Trakoria',
  description: 'Try Trakoria without an account. Explore the overview, transactions, budgets and insights with invented sample data that never leaves the page.',
};

export const PUBLIC_PAGES: readonly PublicPage[] = [
  HOME,
  PREVIEW_PAGE,
  { path: '/whats-new', title: "What's new | Trakoria", description: 'New features, improvements and fixes in every release of Trakoria, the personal expense and budget tracker.' },
  { path: '/legal/privacy', title: 'Privacy Policy | Trakoria', description: 'What Trakoria collects, why, where it is stored, who handles it, and how to export, correct or delete your data.' },
  { path: '/legal/dpdp-notice', title: 'DPDP Notice | Trakoria', description: 'Your data rights under the Indian Digital Personal Data Protection Act, and how to use them with Trakoria.' },
  { path: '/legal/terms', title: 'Terms of Use | Trakoria', description: 'What you can expect from Trakoria, who can use it, and what we ask of you.' },
  { path: '/legal/security', title: 'Security Overview | Trakoria', description: 'What protects your data in Trakoria today, and which protections do not exist yet.' },
];
