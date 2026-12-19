# T-013 Production verification: 2026-12-RC1

Status: **SIGNED-IN PHASE DONE** (test account, 2026-12-19 about 14:40 to 15:00 UTC). Remaining: deploy records (dashboards), cold-start timing, 502 observation period.
Recommendation: **PASS WITH LIMITATIONS**.
Started 2026-12-19. No code, database, environment, deployment or repository-state changes were made in production.

## 1. Release identity (CURRENTLY VERIFIED unless marked)

| Item | Result |
|---|---|
| Release commit | `main` = `2790ae8`: merge of PR #1, parents `df0365d` (previous production) and `6d162d1` (`dev` RC1). Tree identical to `6d162d1`. |
| Frontend (Cloudflare Pages) | Serves `/assets/index-5_8zpNrv.js` containing RC1-only strings (waking-server notice, not-found page). Baked-in config: recovery `https://trakoria.pages.dev/auth/recovery`, callback `https://trakoria.pages.dev/auth/callback`, API `https://trakoria-api.onrender.com`, Supabase project `suxgcpyyhjavgprnlfxj`. |
| Backend (Render) | OpenAPI shows the RC1 contract (`month`/`today` on `/api/secure/data`, `/budgets`, `/export`; amounts number-or-string). `/healthz` returns `{"status":"ok"}`, served by uvicorn. |
| Deploy records (status, time, commit, build logs) | **PENDING:** the browser pane is not signed in to Cloudflare or Render. Live-code evidence above already proves both deploys. |

## 2. Production smoke tests

**Public checks (CURRENTLY VERIFIED, 2026-12-19 14:15 UTC)**

| Check | Result |
|---|---|
| `/`, `/auth/callback`, `/auth/recovery`, `/does-not-exist` | 200, same `index.html` (0.08 to 0.32 s); the app routes client-side (not-found page for unknown paths) |
| `/index.html` | 308 redirect to `/` (Cloudflare normalization) |
| `/healthz` | 200 `ok`, about 90 ms (warm) |
| `/api/auth/me`, `/api/secure/data`, `/api/secure/export` without a token | 401 "Missing bearer authentication token." |
| `/api/secure/data` with a fake token | 401 "Token is invalid." |
| Legacy `/api/data` | 401 (PIN check before the 403 containment) |

**Signed-in checks with the owner-approved test account (CURRENTLY VERIFIED, browser pane).** Claude never handled the password; the owner signed in. Only test-account records were created, and all were removed afterwards.

| # | Check | Result |
|---|---|---|
| S1 | Email/password sign-in → dashboard | PASS: Supabase `token` 200 (1.95 s); `/api/auth/me` 200 (1.22 s); `/api/secure/data?month&today` 200 (1.71 s, first load); about 5 s to dashboard |
| S2 | Repeat dashboard loads (8 month switches) | PASS: all 200; p50 **719 ms**, min 262 ms, max 962 ms (pre-release warm baseline 1.6 to 3.35 s; test account has fewer rows) |
| S3 | Refresh while signed in | PASS: session restored without sign-in; `/me` 78 ms, `/data` 291 ms, dashboard ready in 0.84 s |
| S4 | Escape closes the Add dialog; cancels the delete confirmation | PASS (no request sent on cancel) |
| S5 | Invalid amount `10.005` | PASS: refused with the exact-money message; no request sent |
| S6 | Add ₹123.45 (food, local date 2026-12-19) | PASS: `POST /api/secure/transactions` 200 (998 ms); list shows `-₹123.45`; counted as "₹123 spent outside budgets" (the food budget ended 2026-10-30) |
| S7 | Edit to ₹124.50 | PASS: `PATCH` 200 (550 ms); list shows `-₹124.50`; day total ₹125 (whole rupees by design) |
| S8 | Delete the test transaction | PASS: `DELETE` 200 (632 ms); row gone; totals back to ₹0 |
| S9 | Budgets screen | PASS: active budgets "Counting 2026-12-01 to 2026-12-31"; ended budgets "Not active in this month" |
| S10 | Add a ₹100 food budget starting 2026-12-19, then delete it | PASS: `POST` 200 (793 ms), card "Counting 2026-12-19 to 2026-12-31", overview 4 budgets / ₹16,300; `DELETE` 200 (351 ms), back to 3 / ₹16,200 |
| S11 | `/does-not-exist` | PASS: "Page not found" with a link home |
| S12 | 375 px layout (Overview, Txns, Budgets, More) | PASS: no horizontal overflow; mobile bottom navigation |
| S13 | Console and API errors over the whole session | PASS: no console messages; no 4xx/5xx from API or Supabase |
| S14 | Export download | NOT RUN (browser download; export completeness covered by tests and BUG-008) |
| S15 | Google OAuth, real phone, password reset | OWNER-REPORTED PASS (not re-run by Claude) |

**New defects found**
- **BUG-026:** every save or delete shows the full-screen loader and remounts the dashboard, so the user is sent back to Overview (filters and screen lost).
- **BUG-027:** budgets are deleted immediately, with no confirmation or undo; transactions ask first.

## 3. Bug tracker reconciliation (`docs/qa/BUG_TRACKER.md`)

| Bug | RC1 status | Production retest needed? | Evidence / remaining uncertainty |
|---|---|---|---|
| BUG-001 | Verified (local) | No (hosted equivalent is BUG-002) | Isolation probe 42/42 on the RC1 code |
| BUG-002 | Verified (hosted) | Only after migrations or permission changes | Hosted audit 15 PASS + 1 INFO |
| BUG-003 | Watching | **Yes:** observation period | No 502 since release (owner-reported); none in 2 earlier HARs |
| BUG-004 | Verified (owner-reported) | **Yes:** capture a cold-start timing | Notice and retry released; timing not captured |
| BUG-005 | Verified (production) | Done | Production warm p50 719 ms (262 to 962), refresh load 291 ms, versus 1.6 to 3.35 s before release |
| BUG-006 | Verified (owner-reported) | Evidence capture optional | Production bundle has the correct recovery URL |
| BUG-007 | Resolved | No | Owner should enable MFA |
| BUG-008 | Released | No (owner account is 27 rows) | Verified locally with 2,500 and 10,000 rows |
| BUG-009 | Open | n/a (fix planned after T-013) | Load grows with history |
| BUG-010 | Verified (owner-reported) | Optional | — |
| BUG-011 to 015 | Released / verified (tests) | No | Unit and API tests |
| BUG-016 | Limitation | No | Memory fallback works within a page |
| BUG-018 | Verified (production) | Done | S3 |
| BUG-017, BUG-022 | Owner-reported (phone) + 375 px layout verified | Optional real-device evidence | S12 |
| BUG-010, BUG-021 | Verified (production) | Done | S4, S11 |
| BUG-019 | Open | n/a (decision) | Legacy bot and SQLite routes still present (401/403) |
| BUG-020 | Info | No | Script clients get the Cloudflare challenge |
| BUG-021 | Verified (owner-reported) | No | Routes confirmed publicly |
| **BUG-023** | **New** | — | No CSP or frame protection on the frontend (clickjacking) |
| **BUG-024** | **New** | — | Hashed assets served with `max-age=0` (no long-term caching) |
| **BUG-025** | **New** | — | `/docs` and `/openapi.json` publicly exposed on the API |
| **BUG-026** | **New** | — | Mutations reset the dashboard to Overview (full-screen loader) |
| **BUG-027** | **New** | — | Budget delete has no confirmation |

## 4. Performance and stabilization (pending)

- **Production `/api/secure/data` timing:** warm p50 719 ms (min 262, max 962, n=8); refresh 291 ms; first load after sign-in 1.71 s. About 2 to 4x faster than the pre-release 1.6 to 3.35 s.
- **Cold start after more than 15 minutes idle:** pending.
- **502 observation:** ongoing; none reported.
- **Public asset timings:** root HTML 0.08 s; JS 486 kB (134.6 kB gzip), re-validated on every load (BUG-024).

## 5. Risks and blockers

1. Signed-in evidence depends on an approved test account and owner sign-ins (no passwords are handled by Claude).
2. Deploy records need dashboard access.
3. Render Free cold starts remain (handled, not removed).
4. Dashboard cost grows with history until BUG-009.

## 6. Needed from the owner

1. An approved production **test account** (owner creates it; Claude never handles its password). Test transactions are only created in that account.
2. Sign-ins in the browser pane: Cloudflare, Render (read-only views), Trakoria (test account).
3. One visit after more than 15 minutes of idle, for the cold-start timing.

## 7. Recommendation

**PASS WITH LIMITATIONS.** RC1 is live and behaving correctly in production:
- authentication, session restore, exact money, month-scoped budgets, writes and deletes all work;
- the dashboard is 2 to 4x faster;
- there were no errors.

Limitations:
1. Dashboard deploy records not read.
2. Cold-start timing after idle not yet captured.
3. 502 observation period ongoing.
4. Real-phone and OAuth checks are owner-reported.
5. Two new P3 UX defects (BUG-026, BUG-027) and the BUG-023/024/025 hardening items are open. None blocks the release.
