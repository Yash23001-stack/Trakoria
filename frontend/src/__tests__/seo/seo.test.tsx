// What search engines and link previews get, and what must stay out.
import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import template from '../../../index.html?raw';
import headers from '../../../public/_headers?raw';
import AuthPanel from '../../components/auth/AuthPanel';
import { LEGAL_DOCUMENTS, legalDocumentAt } from '../../legal/documents';
import NotFoundPage from '../../pages/NotFoundPage';
import { resolveRoute } from '../../routes';
import { fileName, renderPage, robotsTxt, sitemapXml } from '../../seo/html';
import { PUBLIC_PAGES, SITE_ORIGIN } from '../../seo/pages';
import { useNoIndex } from '../../seo/useNoIndex';

vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ error: null, loading: false }) }));
afterEach(() => { document.head.innerHTML = ''; });

const parse = (path: string) => new DOMParser().parseFromString(renderPage(template, PUBLIC_PAGES.find((page) => page.path === path)!), 'text/html');
const content = (page: Document, name: string) => {
  const found = page.querySelectorAll(`meta[name="${name}"], meta[property="${name}"]`);
  expect(found, name).toHaveLength(1);
  return found[0].getAttribute('content');
};

describe('public pages', () => {
  it('are the home page, the preview, the release notes and every policy, nothing else', () => {
    expect(PUBLIC_PAGES.map(({ path }) => path).sort()).toEqual(['/', '/preview', '/whats-new', ...LEGAL_DOCUMENTS.map(({ path }) => path)].sort());
    for (const { path } of PUBLIC_PAGES) expect(legalDocumentAt(path) || ['app', 'preview', 'whats-new'].includes(resolveRoute(path)), path).toBeTruthy();
  });

  it.each(PUBLIC_PAGES.map((page) => [page.path, page] as const))('%s has its own complete metadata, once', (path, page) => {
    const html = parse(path);
    expect(html.querySelectorAll('title')).toHaveLength(1);
    expect(html.title).toBe(page.title);
    expect(page.title.length).toBeLessThanOrEqual(60);
    expect(content(html, 'description')).toBe(page.description);
    expect(page.description.length).toBeLessThanOrEqual(160);
    const canonical = html.querySelectorAll('link[rel="canonical"]');
    expect(canonical).toHaveLength(1);
    expect(canonical[0].getAttribute('href')).toBe(SITE_ORIGIN + path);
    expect(content(html, 'og:url')).toBe(SITE_ORIGIN + path);
    expect(content(html, 'og:title')).toBe(page.title);
    expect(content(html, 'og:description')).toBe(page.description);
    expect(content(html, 'og:image')).toBe(`${SITE_ORIGIN}/social-preview.png`);
    expect(content(html, 'twitter:card')).toBe('summary_large_image');
    expect(html.querySelector('meta[name="robots"]')).toBeNull();
    expect(html.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(path === '/' ? 1 : 0);
  });

  it('have different titles and descriptions, and policy titles match the page', () => {
    for (const key of ['title', 'description'] as const) expect(new Set(PUBLIC_PAGES.map((page) => page[key])).size).toBe(PUBLIC_PAGES.length);
    for (const { path, title } of LEGAL_DOCUMENTS) expect(PUBLIC_PAGES.find((page) => page.path === path)!.title).toBe(`${title} | Trakoria`);
  });

  it('link to each other without JavaScript', () => {
    for (const { path } of PUBLIC_PAGES) {
      const text = parse(path).querySelector('noscript')!.innerHTML;
      for (const other of PUBLIC_PAGES) if (other.path !== path) expect(text).toContain(`href="${other.path}"`);
    }
  });

  it('are written where the host looks for them', () => {
    expect(PUBLIC_PAGES.map(fileName)).toEqual(['index.html', 'preview.html', 'whats-new.html', 'legal/privacy.html', 'legal/dpdp-notice.html', 'legal/terms.html', 'legal/security.html']);
  });
});

it('structured data repeats the sign-in page and invents nothing', () => {
  const text = parse('/').querySelector('script[type="application/ld+json"]')!.textContent!;
  const [site, app] = JSON.parse(text)['@graph'];
  expect(site).toMatchObject({ '@type': 'WebSite', name: 'Trakoria', url: `${SITE_ORIGIN}/` });
  expect(app).toMatchObject({ '@type': 'SoftwareApplication', name: 'Trakoria', isAccessibleForFree: true });
  expect(text).not.toMatch(/rating|review|offers|price|operatingSystem|downloadUrl|offline/i);
  render(<AuthPanel />);
  expect(screen.getByText(app.description)).toBeVisible();
  expect(app.description).toMatch(/free to use/i);
});

it('keeps the Search Console tag on the home page', () => {
  expect(content(parse('/'), 'google-site-verification')).toBe('9fCQ4cskiIXbty_WfxOWKEi9tYbjU2fdgSQunkgvqjE');
});

describe('robots.txt and sitemap.xml', () => {
  it('list exactly the canonical public addresses', () => {
    const xml = new DOMParser().parseFromString(sitemapXml(), 'application/xml');
    expect(xml.querySelector('parsererror')).toBeNull();
    expect([...xml.querySelectorAll('loc')].map((loc) => loc.textContent)).toEqual(PUBLIC_PAGES.map(({ path }) => SITE_ORIGIN + path));
    expect(robotsTxt()).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
  });

  it('block nothing, because a blocked page cannot show its noindex', () => {
    expect(robotsTxt()).not.toMatch(/disallow/i);
  });
});

describe('pages kept out of search results', () => {
  it('sends noindex for the sign-in return addresses only', () => {
    expect(headers.match(/X-Robots-Tag/g)).toHaveLength(1);
    expect(headers).toMatch(/^\/auth\/\*\r?\n {2}X-Robots-Tag: noindex/m);
    for (const { path } of PUBLIC_PAGES) expect(path.startsWith('/auth/')).toBe(false);
  });

  it('marks a screen noindex without the home address, and puts it back afterwards', () => {
    document.head.innerHTML = `<link rel="canonical" href="${SITE_ORIGIN}/">`;
    function Screen({ hidden }: { hidden: boolean }) { useNoIndex(hidden); return null; }
    const { rerender } = render(<Screen hidden />);
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    rerender(<Screen hidden={false} />);
    expect(document.head.querySelector('meta[name="robots"]')).toBeNull();
    expect(document.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(1);
  });

  it('gives the not-found page its own title', () => {
    render(<NotFoundPage />);
    expect(document.title).toBe('Page not found | Trakoria');
  });
});
