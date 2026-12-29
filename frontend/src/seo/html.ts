import { ABOUT_TEXT, PUBLIC_PAGES, SITE_ORIGIN, type PublicPage } from './pages';

/** Where index.html leaves room for the parts that differ per page. */
const HEAD_SLOT = '<!--page-head-->';
const NOSCRIPT_SLOT = '<!--page-noscript-->';

const escapeHtml = (text: string) => text
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const pageUrl = ({ path }: PublicPage) => `${SITE_ORIGIN}${path}`;

/** Only facts that the site states itself. No ratings, prices, systems or downloads. */
const STRUCTURED_DATA = {
  '@context': 'https://schema.org',
  '@graph': [
    { '@type': 'WebSite', '@id': `${SITE_ORIGIN}/#website`, name: 'Trakoria', url: `${SITE_ORIGIN}/`, inLanguage: 'en' },
    {
      '@type': 'SoftwareApplication',
      '@id': `${SITE_ORIGIN}/#app`,
      name: 'Trakoria',
      url: `${SITE_ORIGIN}/`,
      description: ABOUT_TEXT,
      applicationCategory: 'FinanceApplication',
      isAccessibleForFree: true,
    },
  ],
};

function head(page: PublicPage): string {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const url = pageUrl(page);
  return [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}" />`,
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Trakoria" />',
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:image" content="${SITE_ORIGIN}/social-preview.png" />`,
    '<meta property="og:image:width" content="1200" />',
    '<meta property="og:image:height" content="630" />',
    '<meta property="og:image:alt" content="Trakoria. Track Money. Own Your Data." />',
    // X takes the title, text and picture from the og: lines.
    '<meta name="twitter:card" content="summary_large_image" />',
    // Data, not a script: the content policy does not block it.
    ...(page.path === '/' ? [`<script type="application/ld+json">${JSON.stringify(STRUCTURED_DATA).replace(/</g, '\\u003c')}</script>`] : []),
  ].join('\n    ');
}

/** For visitors and crawlers without JavaScript, who would otherwise see an empty page. */
function noscript(page: PublicPage): string {
  const links = PUBLIC_PAGES.filter(({ path }) => path !== page.path)
    .map(({ path, title }) => `<li><a href="${path}">${escapeHtml(title)}</a></li>`).join('');
  return `<noscript><h1>${escapeHtml(page.title)}</h1><p>${escapeHtml(page.description)}</p><p>Trakoria needs JavaScript. Please turn it on to continue.</p><ul>${links}</ul></noscript>`;
}

export function renderPage(template: string, page: PublicPage): string {
  for (const slot of [HEAD_SLOT, NOSCRIPT_SLOT]) if (!template.includes(slot)) throw new Error(`index.html has no ${slot}`);
  // Functions, because $ has a meaning in replacement text.
  return template.replace(HEAD_SLOT, () => head(page)).replace(NOSCRIPT_SLOT, () => noscript(page));
}

/** "/legal/privacy" is served from legal/privacy.html. */
export const fileName = ({ path }: PublicPage) => (path === '/' ? 'index.html' : `${path.slice(1)}.html`);

/** Nothing is blocked: a crawler must be able to open a page to see that it is noindex. */
export const robotsTxt = () => `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`;

export const sitemapXml = () => [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
  ...PUBLIC_PAGES.map((page) => `  <url><loc>${escapeHtml(pageUrl(page))}</loc></url>`),
  '</urlset>',
  '',
].join('\n');
