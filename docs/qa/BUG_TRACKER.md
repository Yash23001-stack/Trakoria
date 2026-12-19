# Trakoria Bug Tracker

Retested on 2026-12-19 against `dev` at `5e6b0c0` and against production (`trakoria.pages.dev` and
`trakoria-api.onrender.com`, which runs `main` at `df0365d`).

## How to read this tracker

- **Evidence labels:** CURRENTLY VERIFIED (checked today), HISTORICAL (an older report, not re-run),
  PROPOSED (a hypothesis), UNKNOWN, BLOCKED.
- **QA results:** PASS / FAIL / BLOCKED / NOT RUN / NOT APPLICABLE.
- **State:**
  - OPEN: needs a fix.
  - NEEDS-EVIDENCE: may already be fixed; needs a retest we could not run.
  - FIXED-ON-DEV: fixed and tested on `dev`, not deployed.
  - VERIFIED: fixed and confirmed where it matters.
  - LIMITATION: an accepted constraint.
- **Production runs `main` (`df0365d`).** Nothing marked FIXED-ON-DEV is live yet.
- **An item closes only with a retest result and evidence,** never because an implementation exists.

## Active items (to solve)

| ID | Was | Title | Sev | Module | State | Retest evidence (2026-12-19) | Next action |
|---|---|---|---|---|---|---|---|
| BUG-001 | DB-02 | Financial data isolation not fully verified | P0 | DB / RLS | VERIFIED (local) | CURRENTLY VERIFIED 2026-12-19, isolated local stack with migrations 001 and 002: two-user probe 42 PASS / 0 FAIL (`Trakoria-diagnostics/rls-isolation-20261219`). B cannot read, change, delete, insert into, re-own or re-categorize A's transactions, budgets or categories, directly via PostgREST or via the API; A's rows are re-read unchanged after every attempt. Anonymous access is denied (401 / 42501). The internal functions cannot be called by B or anonymous. Owner controls succeed. Hosted verification is still BUG-002. | Keep the probe as the regression check; rerun after any migration change. Hosted equivalent once BUG-007 and BUG-002 are unblocked. |
| BUG-002 | DB-01 | Hosted grants and RLS not verified | P0 | DB / hosted | VERIFIED | CURRENTLY VERIFIED 2026-12-19: the read-only single-SELECT audit `supabase/review/hosted_security_audit.sql` ran in the owner's signed-in Supabase SQL editor (project `suxgcpyyhjavgprnlfxj`, branch main): 15 PASS + 1 INFO of 16, identical to the local baseline. Postgres 17; migration history `001:initial_schema, 002:foundation_hardening`; RLS on all 3 tables; anon has no table or column rights; authenticated rights exact; 9 policies, all `authenticated` + `user_id = auth.uid()`; 5 internal functions deny EXECUTE to anon/authenticated/authenticator/service_role; function security settings and the 3 ownership/signup triggers present; no other public table, view or function exposed. The audit was proven to flag a deliberately broken, rolled-back configuration locally. | Rerun the audit after any migration or dashboard permission change. |
| BUG-003 | API-01 | `/api/secure/data` returns HTTP 502 | P1 | API / storage | NEEDS-EVIDENCE | Not reproduced: both owner HAR captures (08:47 and 09:00 UTC) returned 200. PROPOSED cause: the app's 10 s Supabase timeout is exceeded when Render's wake-up (BUG-004) coincides with cross-region connection setup (BUG-005). | Deploy BUG-005's fix, then capture any 502 with UTC time and the matching sanitized Render log line (`table`, `status`, `code`, `reason`). |
| BUG-004 | UI-02 | First load stalls about 15 s | P1 | Hosting / auth | FIXED-ON-DEV | CURRENTLY VERIFIED cause (owner HAR): 15.1 s CORS preflight plus 2.2 s GET for `/api/auth/me` while Render Free wakes up. Found while fixing: T-012's 15 s identity timeout would have turned every such cold start into "verification timed out" after release. Fix (dev): timeouts only are retried up to 3 times, 1 s apart, staying in "verifying" and bound to the current token; a "Waking up the server" notice appears after 4 s; 5xx, network and invalid-session behave as before. 12 new tests PASS; 3 of them fail with retries disabled. The wake-up itself remains (free tier). | Verify on prod after release (first load after idle). Keep-alive ping is optional (BUG-020). |
| BUG-005 | new | Dashboard slow even when the server is awake | P1 | API / storage | FIXED-ON-DEV (partial) | CURRENTLY VERIFIED: prod `/api/secure/data` took 1.6 to 3.35 s for 27 rows. The same work takes about 45 ms locally. Render is in Singapore; Supabase is in Sydney (`aws-0-ap-southeast-2`). Option A (`dd326f3`), local with a 95 ms emulated round trip: 420 to 120 ms p50, TCP connections 86 to 2. Not deployed. | Release Option A and measure in production. Cross-region distance remains (a free fix would be a Singapore Supabase project). |
| BUG-006 | UI-07 | Password-recovery link shows "missing, expired, or already used" | P2 | Auth / frontend | FIXED-ON-DEV (likely) | Hosted config CURRENTLY VERIFIED correct: Site URL `https://trakoria.pages.dev`; redirect allowlist includes `/auth/recovery`, `/auth/callback`, `/**` (plus `http://localhost:5175/**` for dev); default email templates (no custom SMTP). PROPOSED cause: production (`df0365d`) still has AUTH-04. Its `isPasswordRecovery` is recomputed on every auth event as `PASSWORD_RECOVERY \|\| (session && URL marker)`, so once the SDK clears `#type=recovery` from the URL the next event drops recovery mode and the page shows this message. Fixed on dev by T-012 (`1d54b07`). Default Supabase email is rate-limited, and each new request invalidates earlier links. | Retest with one fresh link after release. Cloudflare `VITE_SUPABASE_RECOVERY_REDIRECT_URL` still unchecked. |
| BUG-007 | new | Supabase account access lost | P1 | Operations | VERIFIED (resolved) | Owner regained access on 2026-12-19; dashboard session confirmed (project "Trakoria", org "yash's Org"). | Owner: enable MFA on the Supabase account and record which login owns it; consider a second owner. |
| BUG-008 | DATA-001 | Only the newest 1,000 transactions are read | P1 | API / storage | FIXED-ON-DEV | CURRENTLY VERIFIED: `2c9ed75` adds keyset paging; locally 10,000 seeded rows now return 10,000. 16 tests fail on the old code and pass on the new. Production is still affected for accounts with more than 1,000 transactions (dashboard, budgets, CSV export, backup). | Release. |
| BUG-009 | new | Dashboard downloads every transaction on each load | P2 | API / frontend | OPEN | CURRENTLY VERIFIED locally: 10,000 rows take about 1.0 s and send 1.5 MB. | Load only the viewed month plus the windows that yearly/custom budgets need; compute spend in the database. Export and backup keep the full read. |
| BUG-010 | new | "Cancel Esc" labels without an Escape handler | P3 | Frontend | OPEN | CURRENTLY VERIFIED: 3 dialogs (Add, Edit, Confirm delete) show "Esc", but only `FilterDropdown` handles Escape. | Add Escape-to-close (and check focus handling) or drop the label. |
| BUG-011 | ACC-03 | No input length limit before money parsing | P3 | Accounting / API | OPEN | CURRENTLY VERIFIED: parsing is linear and rejects oversized input (5M digits takes about 92 ms; adversarial grouping is also linear). No length cap exists, and request bodies are unbounded. | Reject amount text over about 32 characters before regex and Decimal parsing. |
| BUG-012 | ACC-02 | Identifiers not normalized | P3 | Accounting | OPEN | CURRENTLY VERIFIED (static): `_identifier` only rejects blank strings, so `"cat-a "` and `"cat-a"` count as different categories. Practical risk is low because IDs are database UUIDs. | Reject leading or trailing whitespace in identifiers. |
| BUG-013 | ACC-04 | Unicode test coverage gap | P3 | Tests | OPEN (tests) | Behaviour PASS (probe): Devanagari and fullwidth digits, NBSP separators, the Unicode minus sign and zero-width characters are all rejected, and Unicode dates are rejected. "₹ + NBSP + 12.00" is accepted, which is harmless. Tests cover only one Arabic-Indic case. | Add parametrized tests. |
| BUG-014 | ACC-06 | Income-only test coverage gap | P3 | Tests | OPEN (tests) | Behaviour PASS (probe): income 5000.00, expenses 0.00, budget spent 0, left to spend unchanged. No test. | Add a test. |
| BUG-015 | ACC-07 | Immutability test coverage gap | P3 | Tests | OPEN (tests) | Behaviour PASS (probe): rules are frozen (`FrozenInstanceError`) and inputs are unchanged after `evaluate`. No test. | Add a test. |
| BUG-016 | AUTH-06 | Session lost when browser storage is denied | P2 | Auth | LIMITATION (mitigated) | PASS: SDK memory fallback test; callback navigation is now reactive with no full-page reload (T-012). A real reload or new tab with denied storage still signs the user out. | Optional: tell the user when storage is unavailable. |
| BUG-017 | UI-01 | Mobile OAuth loop or stuck callback | P1 | Auth / frontend | NEEDS-EVIDENCE | The T-012 fixes are on `dev` only; production runs the old callback code. Desktop Google sign-in worked in prod today. Real-device test: NOT RUN. | Retest on a real phone after release. |
| BUG-018 | UI-06 | Session restore after page refresh | P2 | Auth | FIXED-ON-DEV | PASS: AuthProvider and AuthLifecycle restore tests. Production verification NOT RUN (old code live). | Retest after release. |
| BUG-019 | DB-03 | Legacy SQLite path | P3 | Backend | VERIFIED (API) / OPEN (residual) | CURRENTLY VERIFIED: all 5 legacy `/api/*` SQLite routes return 403 (7 tests PASS). Residual: `backend/bot.py` (Telegram bot) still reads and writes SQLite directly; it is not part of the deployed API. | Decide: remove `bot.py` or move it to per-user storage. |
| BUG-020 | new | Cloudflare bot check blocks non-browser API clients | P3 | Hosting | OPEN (info) | CURRENTLY VERIFIED: `curl` to `/healthz` gets HTTP 429 "Just a moment..." from Render's Cloudflare edge. Browsers pass. | Matters for monitoring and keep-alive (BUG-004); test a pinger before relying on it. |
| BUG-021 | new | Unknown routes return the app with HTTP 200 | P3 | Frontend | OPEN | CURRENTLY VERIFIED: `/does-not-exist` returns 200 with `index.html` (SPA fallback via `_redirects`). | Show a not-found screen for unknown paths. |
| BUG-022 | UI-04/05 | Mobile dropdown and date display | P3 | Frontend | NEEDS-EVIDENCE | HISTORICAL fix reported. Code present: custom `FilterDropdown` with keyboard and Escape support; native date inputs. Dropdowns are exercised indirectly by page tests. Real-device test NOT RUN. | Check on a real phone after release. |

## Fixed and verified on `dev` (awaiting release)

| Was | Title | Evidence (2026-12-19) | Commit |
|---|---|---|---|
| AUTH-01 | Duplicate OAuth callback completion | PASS: "completes exactly once across rerenders and duplicate same-token events"; AuthLifecycle dedupe test | `1d54b07` |
| AUTH-02 | Callback hangs without a session | PASS: "terminates a callback without a session…"; "shows a terminal error without a restored session" | `1d54b07` |
| AUTH-03 | Stale restoration overwrites newer sign-in | PASS: "ignores a delayed restore after …"; AuthActionRaces suites | `1d54b07` |
| AUTH-04 | Recovery mode lost on TOKEN_REFRESHED | PASS: "preserves recovery across ordinary events…"; RecoveryCompletionRaces (12 tests) | `1d54b07` |
| AUTH-05 | No identity verification timeout | PASS: identity tests: bounded timeout, abort, body-parse bound, retry | `1d54b07` |
| AUTH-07 / ENG-05 | JWKS verifier and cache recreated per request | PASS: 6 cache tests. Local stack: one cold JWKS fetch, warm requests use the cache (cached auth under 1.1 ms) | `1d54b07` |
| ACC-01 | Decimal overflow or Infinity under a caller context | PASS: caller-context tests (3 contexts) plus the `exact_context` test | `a4e3bcb` |
| ACC-05 | Malformed-field coverage | PASS: `test_missing_invalid_or_duplicate_input_fails_before_returning_totals`, invalid rules and inputs tests | `68b66ea`, `5432415` |
| (step 5) | Budget spend ignored budget dates and the viewed month | PASS: 20 budget-period tests plus API month tests | `5432415`, `f5860b0` |
| (step 5) | Money sent as floats; float arithmetic in the UI | PASS: exact-string API tests; 47 integer-paise tests | `f5860b0`, `3c275a1`, `7b0964b` |
| (step 5) | `todayISO()` used UTC (wrong date before 05:30 IST) | PASS: local-date tests | `7b0964b` |
| (step 5) | Usage capped at 100%; over-budget hidden | PASS: display tests ("Over by", real percentage) | `7b0964b` |
| (step 5) | `"NaN"`/`"Infinity"` amounts gave a 500; `"1e3"` accepted | PASS: 422 tests | `f5860b0` |

Auth suites on `dev`: 111 frontend tests (13 files) and 23 backend JWT/JWKS tests, all PASS.

## Verified fixed in production

| Was | Title | Evidence (2026-12-19) |
|---|---|---|
| UI-03 | Cloudflare SPA fallback and direct-route refresh | CURRENTLY VERIFIED: `/auth/callback`, `/auth/recovery`, `/dashboard/budgets` and `/does-not-exist` all return 200 with the same `index.html` |
| ENG-01 | Google OAuth invalid client secret | CURRENTLY VERIFIED (indirect): Google sign-in succeeded on prod in the owner HAR |
| ENG-02 | Cloudflare `npm ci` lockfile mismatch | CURRENTLY VERIFIED (local): lockfile v3 root dependencies match `package.json`. Cloudflare build log not checked |
| ENG-03 | `node_modules` tracked by Git | CURRENTLY VERIFIED: 0 tracked `node_modules` files |
| ENG-04 | Frontend localhost vs 127.0.0.1 test expectations | CURRENTLY VERIFIED: frontend 251 of 251 PASS |

## Suggested order

1. **Security first:** BUG-001 (local 42/42), BUG-002 (hosted 15 PASS + 1 INFO) and BUG-007 are done.
2. **Reliability:** BUG-004 fixed on dev. Release BUG-004, BUG-005 and BUG-008 together, then watch BUG-003.
3. **Small fixes on `dev`:** BUG-010, BUG-011, BUG-012, BUG-013 to BUG-015, BUG-021.
4. **Larger work:** BUG-009, BUG-006 (after access), BUG-019 decision.
5. **After release, on real devices:** BUG-017, BUG-018, BUG-022.
