# T-013 Production verification: 2026-12-RC1

Status: **IN PROGRESS** (read-only parts done; signed-in evidence pending owner sign-ins).
Interim recommendation: **PASS WITH LIMITATIONS**. Final verdict after Phases 2 and 4 evidence.
Started 2026-12-19. No code, database, environment, deployment or repository-state changes were made in production.

## 1. Release identity (CURRENTLY VERIFIED unless marked)

| Item | Result |
|---|---|
| Release commit | `main` = `2790ae8`: merge of PR #1, parents `df0365d` (previous production) and `6d162d1` (`dev` RC1). Tree identical to `6d162d1`. |
| Frontend (Cloudflare Pages) | Serves `/assets/index-5_8zpNrv.js` containing RC1-only strings (waking-server notice, not-found page). Baked-in config: recovery `https://trakoria.pages.dev/auth/recovery`, callback `https://trakoria.pages.dev/auth/callback`, API `https://trakoria-api.onrender.com`, Supabase project `suxgcpyyhjavgprnlfxj`. |
| Backend (Render) | OpenAPI shows the RC1 contract (`month`/`today` on `/api/secure/data`, `/budgets`, `/export`; amounts number-or-string). `/healthz` returns `{"status":"ok"}`, served by uvicorn. |
| Deploy records (status, time, commit, build logs) | **PENDING:** needs read-only access to the Cloudflare and Render dashboards (owner sign-in). |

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

**Signed-in checks:** the owner ran the RC1 post-deploy list and reported all PASS. That is OWNER-REPORTED, without network or console evidence. Independent evidence is pending with an approved test account (see Section 6):

- Sign-in (Google and email); refresh restores the session.
- Password reset, single fresh link.
- Dashboard data and month switching.
- Transaction create, edit and delete (test account only).
- Budget figures and monthly summary; date and money correctness.
- Export completeness.
- Mobile layout, dropdowns and dates.
- Console and network errors.

## 3. Bug tracker reconciliation (`docs/qa/BUG_TRACKER.md`)

| Bug | RC1 status | Production retest needed? | Evidence / remaining uncertainty |
|---|---|---|---|
| BUG-001 | Verified (local) | No (hosted equivalent is BUG-002) | Isolation probe 42/42 on the RC1 code |
| BUG-002 | Verified (hosted) | Only after migrations or permission changes | Hosted audit 15 PASS + 1 INFO |
| BUG-003 | Watching | **Yes:** observation period | No 502 since release (owner-reported); none in 2 earlier HARs |
| BUG-004 | Verified (owner-reported) | **Yes:** capture a cold-start timing | Notice and retry released; timing not captured |
| BUG-005 | Released | **Yes:** production dashboard timing | Local 420 → 120 ms at 95 ms RTT; production unmeasured (baseline 1.6 to 3.4 s) |
| BUG-006 | Verified (owner-reported) | Evidence capture optional | Production bundle has the correct recovery URL |
| BUG-007 | Resolved | No | Owner should enable MFA |
| BUG-008 | Released | No (owner account is 27 rows) | Verified locally with 2,500 and 10,000 rows |
| BUG-009 | Open | n/a (fix planned after T-013) | Load grows with history |
| BUG-010 | Verified (owner-reported) | Optional | — |
| BUG-011 to 015 | Released / verified (tests) | No | Unit and API tests |
| BUG-016 | Limitation | No | Memory fallback works within a page |
| BUG-017, 018, 022 | Verified (owner-reported) | **Yes:** evidence with the test account and a phone | Owner-reported only |
| BUG-019 | Open | n/a (decision) | Legacy bot and SQLite routes still present (401/403) |
| BUG-020 | Info | No | Script clients get the Cloudflare challenge |
| BUG-021 | Verified (owner-reported) | No | Routes confirmed publicly |
| **BUG-023** | **New** | — | No CSP or frame protection on the frontend (clickjacking) |
| **BUG-024** | **New** | — | Hashed assets served with `max-age=0` (no long-term caching) |
| **BUG-025** | **New** | — | `/docs` and `/openapi.json` publicly exposed on the API |

## 4. Performance and stabilization (pending)

- **Production `/api/secure/data` timing:** pending. Needs a signed-in session (test account) in the browser pane.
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
