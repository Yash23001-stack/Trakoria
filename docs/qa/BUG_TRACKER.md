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
- **Production runs `main` `9769bfe` (2026-12-RC2, deployed 2026-12-19; checked 2026-12-20).** RELEASED = live; VERIFIED (owner-reported) = the owner confirmed it in the post-deploy checks.
- **An item closes only with a retest result and evidence,** never because an implementation exists.

## Active items (to solve)

| ID | Was | Title | Sev | Module | State | Retest evidence (2026-12-19) | Next action |
|---|---|---|---|---|---|---|---|
| BUG-001 | DB-02 | Financial data isolation not fully verified | P0 | DB / RLS | VERIFIED (local) | CURRENTLY VERIFIED 2026-12-19, isolated local stack with migrations 001 and 002: two-user probe 42 PASS / 0 FAIL (`Trakoria-diagnostics/rls-isolation-20261219`). B cannot read, change, delete, insert into, re-own or re-categorize A's transactions, budgets or categories, directly via PostgREST or via the API; A's rows are re-read unchanged after every attempt. Anonymous access is denied (401 / 42501). The internal functions cannot be called by B or anonymous. Owner controls succeed. Hosted verification is still BUG-002. | Keep the probe as the regression check; rerun after any migration change. Hosted equivalent once BUG-007 and BUG-002 are unblocked. |
| BUG-002 | DB-01 | Hosted grants and RLS not verified | P0 | DB / hosted | VERIFIED | CURRENTLY VERIFIED 2026-12-19: the read-only single-SELECT audit `supabase/review/hosted_security_audit.sql` ran in the owner's signed-in Supabase SQL editor (project `suxgcpyyhjavgprnlfxj`, branch main): 15 PASS + 1 INFO of 16, identical to the local baseline. Postgres 17; migration history `001:initial_schema, 002:foundation_hardening`; RLS on all 3 tables; anon has no table or column rights; authenticated rights exact; 9 policies, all `authenticated` + `user_id = auth.uid()`; 5 internal functions deny EXECUTE to anon/authenticated/authenticator/service_role; function security settings and the 3 ownership/signup triggers present; no other public table, view or function exposed. The audit was proven to flag a deliberately broken, rolled-back configuration locally. | Rerun the audit after any migration or dashboard permission change. |
| BUG-003 | API-01 | `/api/secure/data` returns HTTP 502 | P1 | API / storage | NEEDS-EVIDENCE | No 502 reported in the post-deploy checks (owner-reported). Not reproduced in two HAR captures before release. The release reduces cross-region connection cost (BUG-005) and handles wake-up timeouts (BUG-004). | Watch: record UTC time and the sanitized Render log line if a 502 appears; close after a quiet observation period. |
| BUG-004 | UI-02 | First load stalls about 15 s | P1 | Hosting / auth | VERIFIED (owner-reported) | Released in 2026-12-RC1 (`main` `2790ae8`); owner-reported PASS in the post-deploy checks on 2026-12-19 (details not shared). Previously: timeouts retried up to 3 times with a waking notice; 12 tests. 2026-12-20 (informal): one Render cold start of about 35 to 45 s, read from the Render wake-up page timestamps; warm requests afterwards 80 to 100 ms. | Optional: capture first-load timing after idle. |
| BUG-005 | new | Dashboard slow even when the server is awake | P1 | API / storage | VERIFIED (production) | T-013 S2/S3 (2026-12-19, test account): warm `/api/secure/data` p50 719 ms (262 to 962, n=8), refresh 291 ms, versus 1.6 to 3.35 s before release. Cross-region distance remains. | None (region move is optional future work). |
| BUG-006 | UI-07 | Password-recovery link shows "missing, expired, or already used" | P2 | Auth / frontend | VERIFIED (owner-reported) | Released in 2026-12-RC1 (`main` `2790ae8`); owner-reported PASS in the post-deploy checks on 2026-12-19 (details not shared). Production bundle uses `https://trakoria.pages.dev/auth/recovery` (CURRENTLY VERIFIED). Cause was AUTH-04 in the old frontend. | None. |
| BUG-007 | new | Supabase account access lost | P1 | Operations | VERIFIED (resolved) | Owner regained access on 2026-12-19; dashboard session confirmed (project "Trakoria", org "yash's Org"). | Owner: enable MFA on the Supabase account and record which login owns it; consider a second owner. |
| BUG-008 | DATA-001 | Only the newest 1,000 transactions are read | P1 | API / storage | RELEASED | Released in 2026-12-RC1. Verified locally (10,000 and 2,500 rows fully returned). The owner's account (27 transactions) cannot exercise the cap. | None. |
| BUG-009 | new | Dashboard downloads every transaction on each load | P2 | API / frontend | VERIFIED (production) | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: viewing December, CSV and JSON exports both held all 28 transactions (27 October, 1 December) and the JSON backup held all 5 budgets (`config.budgetItems`). Dashboard data ready in 0.46 / 0.83 / 1.16 s (median about 0.83 s; RC1 warm p50 0.72 s), one round trip (monthly budgets only). `85383ec`, `81644fd`, `9caf512`: round 1 reads budgets and the viewed month's transactions in parallel; only when an active weekly/yearly/custom window leaves the month are the missing ranges read, as lean rows, one parallel request per calendar month. Responses carry the month only; export and backup read everything (the Data screen now downloads them from the server; it previously exported only the loaded month). 36 equivalence cases against full-history evaluation (38 of 40 fail if the extra ranges are dropped). Local, 95 ms RTT, 10,000 rows with a yearly budget: about 1,020 ms (RC1) → 313 ms; response 1.5 MB → 82 kB. Trade-off: accounts with a yearly/custom/month-crossing weekly budget pay one extra round trip (small accounts 117 → 237 ms locally); monthly-only accounts keep one round. | Database-side aggregates (T-015) would remove the extra round for yearly/custom budgets. |
| BUG-010 | new | "Cancel Esc" labels without an Escape handler | P3 | Frontend | VERIFIED (production) | T-013 S4: Escape closes the Add dialog and cancels the delete confirmation; no request sent. | None. |
| BUG-011 | ACC-03 | No input length limit before money parsing | P3 | Accounting / API | FIXED-ON-DEV | `f4785bf`: amount text over 64 raw / 32 trimmed characters is rejected before regex or Decimal work (`parse_human`, `parse_canonical`, API `Money`, frontend `parseMoneyInput`). 100 x 1M-digit inputs are rejected in under 0.5 s. Tests fail with the cap removed. | None. |
| BUG-012 | ACC-02 | Identifiers not normalized | P3 | Accounting | FIXED-ON-DEV | `ada7720`: shared `require_identifier` refuses non-strings, blank or padded values and ids over 128 characters in `budgets.py` and `budget_periods.py`. UUIDs and `uncategorized` pass. 5 cases fail with the old check. | None. |
| BUG-013 | ACC-04 | Unicode test coverage gap | P3 | Tests | VERIFIED | `34b7eba`: 12 non-ASCII money cases (backend and frontend) and 4 date cases rejected; NBSP after ₹ documented as accepted. | None. |
| BUG-014 | ACC-06 | Income-only test coverage gap | P3 | Tests | VERIFIED | `34b7eba`: income-only months in both calculators: no spending, budgets untouched. | None. |
| BUG-015 | ACC-07 | Immutability test coverage gap | P3 | Tests | VERIFIED | `34b7eba`: inputs unchanged after evaluation; rules, entries and results frozen (both calculators). | None. |
| BUG-016 | AUTH-06 | Session lost when browser storage is denied | P2 | Auth | LIMITATION (mitigated) | PASS: SDK memory fallback test; callback navigation is now reactive with no full-page reload (T-012). A real reload or new tab with denied storage still signs the user out. | Optional: tell the user when storage is unavailable. |
| BUG-017 | UI-01 | Mobile OAuth loop or stuck callback | P1 | Auth / frontend | VERIFIED (owner-reported) | Released in 2026-12-RC1 (`main` `2790ae8`); owner-reported PASS in the post-deploy checks on 2026-12-19 (details not shared). Mobile sign-in. | Re-check if mobile issues are reported. |
| BUG-018 | UI-06 | Session restore after page refresh | P2 | Auth | VERIFIED (production) | T-013 S3: refresh restored the session (`/me` 78 ms, `/data` 291 ms). | None. |
| BUG-019 | DB-03 | Legacy SQLite path | P3 | Backend | RELEASED | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: `/api/data` returns 404. `325836b`: removed the 5 legacy SQLite routes, `verify_pin`, the config loader, `backend/{bot,db,parser,export}.py`, `backend/config.json`, the frontend PIN client functions and the unused `AiInsights` component. The bot could not run in production (no Telegram dependency in requirements). Tests assert the routes return 404/405 with or without a PIN, the modules are gone, and secure routes still require a token. No data files touched (none tracked). | Owner: confirm no Render background worker runs `bot.py`; optionally remove unused `APP_PIN`/`BOT_TOKEN`/`CHAT_ID` env vars on Render (owner action). |
| BUG-020 | new | Cloudflare bot check blocks non-browser API clients | P3 | Hosting | OPEN (info) | CURRENTLY VERIFIED: `curl` to `/healthz` gets HTTP 429 "Just a moment..." from Render's Cloudflare edge. Browsers pass. | Matters for monitoring and keep-alive (BUG-004); test a pinger before relying on it. |
| BUG-021 | new | Unknown routes return the app with HTTP 200 | P3 | Frontend | VERIFIED (production) | T-013 S11: `/does-not-exist` renders "Page not found". | None. |
| BUG-022 | UI-04/05 | Mobile dropdown and date display | P3 | Frontend | VERIFIED (owner-reported) | Released in 2026-12-RC1 (`main` `2790ae8`); owner-reported PASS in the post-deploy checks on 2026-12-19 (details not shared). Mobile dropdown and date. | None. |
| BUG-023 | new | No Content-Security-Policy or frame protection on the frontend | P2 | Hosting / security | FIXED-ON-DEV (CSP enforcing) | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: `X-Frame-Options: DENY`, nosniff, referrer and permissions policies and the Report-Only CSP are live. No CSP reports in the console across email sign-in, dashboard, add/edit/delete, budgets and both exports. Google sign-in NOT RUN (owner skipped); low risk: it is a full-page redirect (not governed by CSP) and the callback makes the same Supabase calls. On dev (uncommitted): header switched to `Content-Security-Policy`; a test now requires the enforcing header. `1b4f289`: `_headers` with `X-Frame-Options: DENY`, nosniff, referrer and permissions policies; CSP limited to self, the API and the Supabase project, shipped as Report-Only so it cannot break sign-in. A test guards the file. | Release as RC3. After deploy: check the header, sign in with email and Google, watch the console. Rollback: rename the header back to `-Report-Only`. |
| BUG-024 | new | Hashed assets not cached long-term | P3 | Hosting / performance | VERIFIED (production) | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: `/assets/index-*.js` served with `public, max-age=31536000, immutable`; `/` with `max-age=0, must-revalidate`. `1b4f289`: `/assets/*` served with `Cache-Control: public, max-age=31536000, immutable`; HTML stays revalidated. | None. |
| BUG-025 | new | API docs and schema publicly exposed | P3 | Backend / security | VERIFIED (production) | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: `/healthz` returns `{"status":"ok","revision":"9769bfe"}`; `/docs`, `/redoc`, `/openapi.json` return 404. `d1e2c91`: `/docs`, `/redoc` and `/openapi.json` off unless `TRAKORIA_EXPOSE_API_DOCS=1`; `/healthz` adds `revision` from Render's `RENDER_GIT_COMMIT`, replacing OpenAPI as the deploy-version check. | None. |
| BUG-026 | new | Saving or deleting resets the dashboard to Overview | P3 | Frontend / UX | VERIFIED (production) | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: editing a test expense (₹1 → ₹2) on Transactions with a search filter active stayed on Transactions, kept the filter and showed the new amount. Test expense deleted afterwards. `1addcf6`: saves and deletes reload quietly (as month switching does); the visible reload remains for first load, account change and retry. 7 tests hold the reload open; 6 fail with the old behaviour. | None. |
| BUG-027 | new | Budget delete has no confirmation | P3 | Frontend / UX | VERIFIED (production) | CURRENTLY VERIFIED: RC2 (`main` `9769bfe`) production check 2026-12-20, test account: budget Delete opens "Delete this budget?" naming the budget; Escape closes it and all 5 budgets remain. `6c55181`: budget delete opens a confirmation (Escape/Cancel keep it) and shows a failed delete instead of ignoring it. | None. |
| BUG-028 | new | Data screen (exports) unreachable on phone-width layout | P3 | Frontend / mobile | OPEN | CURRENTLY VERIFIED 2026-12-20 (production, 711 px pane): the mobile bottom bar has Home, Txns, Add, Budgets, More; More opens Settings; there is no route to Data. Exports were reachable only at desktop width. | Fix in T-014 (Mobile & PWA): add Data to the More screen or bottom bar. |
| BUG-029 | new | Dead month-only export code | P3 | Frontend / cleanup | OPEN | CURRENTLY VERIFIED 2026-12-20: `components/ActivitySidebar.tsx` and `components/activity/DataOperations.tsx` (client-side CSV/JSON of loaded transactions only, the pre-BUG-009 behaviour) are not imported anywhere, so not reachable. | Delete both files so the month-only export cannot be rewired. |

## Fixed on `dev`, released in 2026-12-RC1 (`2790ae8`)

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
3. **Small fixes on `dev`:** done (BUG-010 to BUG-015, BUG-021).
4. **Larger work:** BUG-009, BUG-006 (after access), BUG-019 decision.
5. **After release, on real devices:** BUG-017, BUG-018, BUG-022.
