# SEO before v3.1.1: implementation report

2026-12-29, on `dev` over `5e2b417`. Uncommitted, not deployed.

**Verdict: READY WITH LIMITATIONS.** All local checks pass. How Cloudflare serves the new files is not yet checked on a deployment, and Search Console is not set up.

## 1. What was found

| Item | Before |
|---|---|
| Titles | Changed by JavaScript only; the HTML had the same title on every address |
| Description | One for all pages on `dev`; none on the live site |
| Canonical address, link previews, structured data | None |
| `/robots.txt`, `/sitemap.xml` | Live: status 200 with the app's HTML |
| `/auth/callback`, `/auth/recovery` | No `noindex` |
| Unknown addresses | "Page not found" on screen, but status 200 and nothing against indexing |
| Home page | Name and tagline; no text about what Trakoria is |
| Cloudflare preview sites | `noindex` is already sent by Cloudflare (seen on `dev.trakoria.pages.dev`) |

The live site still runs an older release without `/preview`, `/whats-new` and these policies.

## 2. What changed

- The build writes one HTML file per public page, each with its own title, description, canonical address, Open Graph lines and X card. No new dependency.
- The build also writes `robots.txt` and `sitemap.xml` from the same list, `frontend/src/seo/pages.ts`. If the site moves, change `SITE_ORIGIN` there.
- Visitors without JavaScript see the page's title, description and links to the other public pages.
- `/auth/*` gets the header `X-Robots-Tag: noindex`. Unknown addresses and `/auth/*` also get a `noindex` line from the app.
- Sign In shows a heading and three short sentences below the version line. The form did not change.
- New link preview picture, 1200 x 630, 29 KB, made from the app icon.

`_redirects` and the way people sign in did not change.

## 3. Files

Changed, in `frontend/`: `index.html`, `vite.config.js`, `public/_headers`, `src/App.tsx`, `src/components/auth/AuthPanel.tsx`, `src/pages/NotFoundPage.tsx`, `src/pages/PreviewPage.tsx`, `src/__tests__/preview/PreviewPage.test.tsx`.

New, in `frontend/`: `src/seo/pages.ts`, `src/seo/html.ts`, `src/seo/useNoIndex.ts`, `src/__tests__/seo/seo.test.tsx`, `public/social-preview.png`.

Documents: this file and `docs/progress/DEVELOPMENT_LOG.md`.

## 4. Pages to index

All under `https://trakoria.pages.dev`, and exactly the content of the sitemap:

| Address | Title |
|---|---|
| `/` | Trakoria \| Track Money. Own Your Data. |
| `/preview` | Preview with Sample Data \| Trakoria |
| `/whats-new` | What's new \| Trakoria |
| `/legal/privacy` | Privacy Policy \| Trakoria |
| `/legal/dpdp-notice` | DPDP Notice \| Trakoria |
| `/legal/terms` | Terms of Use \| Trakoria |
| `/legal/security` | Security Overview \| Trakoria |

`/signup` is the home page with another form open. Its canonical address is `/`, and it is not in the sitemap.

## 5. Kept out

- **Dashboard, transactions, budgets, insights, settings, account:** they have no address of their own. They appear at `/` only after sign-in, so a crawler gets the sign-in page. Access is protected by sign-in and the database rules, not by SEO settings.
- **`/auth/callback`, `/auth/recovery`:** `noindex` by header and in the page.
- **Unknown addresses:** `noindex` in the page. The status stays 200 because of the fallback. A real 404 needs a `404.html`, which switches off the fallback that sign-in uses. Not worth that risk now.
- **`robots.txt` blocks nothing.** A crawler that may not open a page cannot see its `noindex`.

## 6. Structured data

`WebSite` and `SoftwareApplication` on the home page only. The description is the same text as on the sign-in page. "Free" is from the Terms of Use. Left out: ratings, reviews, price offers, operating systems, downloads. Google shows no rich result for an app without ratings; the data only helps it to understand the name and purpose.

No text claims offline use: the app needs an internet connection.

## 7. Checks

| Check | Result |
|---|---|
| Frontend tests | 855 passed, 0 failed (three parallel parts). After a last spacing change, the related tests ran again: passed |
| TypeScript, ESLint, Vite build, `git diff --check` | Exit 0 |
| Every public address opened directly, 375 and 1280 px, headless Chrome | Right title, one canonical address, no error, no content policy violation, no request to another host, no sideways scrolling |
| `/auth/*` and an unknown address | `noindex`, no canonical address |
| `robots.txt`, `sitemap.xml`, picture | Right type; the sitemap is valid XML with 7 addresses |
| Structured data | Valid JSON, compared with the visible text by a test. **Not run:** Google's Rich Results Test |
| Keyboard, home and preview, 1280 px | Tab reaches the controls in reading order |
| Largest paint (LCP), one local run each | Phone size with slowed network and processor: `/` 1.9 s, `/preview` 2.3 s, `/legal/privacy` 1.3 s. Layout shift 0 |

These ran on a local server that copies Cloudflare's documented rules and uses the real `_headers` file. They are not live results. On the live site only the state before this change was checked. That check also showed that real files win over the `/* /index.html 200` rule.

**Not run:** the live site with this change, a real phone, a screen reader, backend tests (unchanged).

## 8. Known limits

- The page text itself needs JavaScript. Google runs it; some other crawlers see only the title, description and links.
- The script is 603 KB (172 KB compressed) and is loaded on every page, also the policies. Splitting it is a separate task.
- The sign-in page has no `main` landmark, as before.
- The home page title keeps the product identity, so it does not contain "expense" or "budget". The description and heading do.

## 9. For the owner

1. **After pushing `dev`, before the release,** open `/legal/privacy` on the Cloudflare preview site and view the page source. The title must be "Privacy Policy | Trakoria". Check that `/auth/callback` still opens the app. `noindex` on every page is normal on a preview site.
2. **After the release,** check `/robots.txt`, `/sitemap.xml` and the source of `/legal/privacy` on the live site. `/auth/recovery` must send `X-Robots-Tag: noindex`, and `/` must not.
3. **Search Console:** add `https://trakoria.pages.dev/` as a "URL prefix" property. A "Domain" property needs DNS access, which `pages.dev` does not give. The "HTML tag" is in `frontend/index.html` since 2026-12-29; click Verify once the release is live, and keep the tag.
4. Submit `sitemap.xml` there and ask for indexing of `/` and `/preview`.
5. Run Google's Rich Results Test on the home page, and send yourself the link in a chat app to see the picture.

Search engines decide if and when they list a page.
