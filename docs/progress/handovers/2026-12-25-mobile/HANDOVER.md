# Handover: Trakoria mobile (T-014)

Written 2026-12-25, after release RC5. For a new chat that knows nothing about earlier work. This repository is public: no secrets, account names or financial data belong here.

## 1. Start here

| | |
|---|---|
| Product | Trakoria, a personal finance app. "Track Money. Own Your Data." |
| Owner | Yash. Decides scope, runs every Git write, database change and release |
| **Work in** | `C:\Yash Personal\Trakoria-worktrees\integration`, branch `dev`. The folder name is old; it is the `dev` checkout |
| Do not work in | `C:\Yash Personal\Trakoria` (old `main`). Keep it: it holds `backend\.venv`, `.env` and the `node_modules` that `dev` links to |
| Also keep | `auth-p1`, `auth-qa`, `grants-audit` worktrees and `Trakoria-integration`: old uncommitted work |
| Live site | https://trakoria.pages.dev (Cloudflare Pages) |
| Live API | https://trakoria-api.onrender.com, spare https://trakoria-api-2.onrender.com (Render Free) |
| Sign-in and database | Supabase Free, PostgreSQL 17 |
| Released | `main` `19a51b5`. Same files as `dev` `e2d2661` |

**Read next:** `docs/PROJECT_CHARTER.md`, `docs/ROADMAP.md`, `docs/release/2026-12-RC5.md`, then the last entries of `docs/progress/DEVELOPMENT_LOG.md` and `docs/qa/BUG_TRACKER.md`.

## 2. Rules from the owner

- **Free services only.** No paid plan, domain or recurring service. Nothing that needs a payment card without asking.
- **Never run Git writes** (`add`, `commit`, `push`, `merge`, `rebase`, `reset`, `stash`, branch changes) or deployments. Give exact commands instead, one per block, in the form `git -C "C:\Yash Personal\Trakoria-worktrees\integration" ...`, so they work from any folder. Name exact files; never `git add .`.
- Merging `dev` into `main` releases the site and the API. It needs the owner's approval every time.
- Database migrations: write and test them, then the owner runs them. Never edit an applied migration (001, 002, 004).
- Do not claim offline use, end-to-end encryption or zero-knowledge. None exists.
- Evidence for every claim: PASS, FAIL, BLOCKED or NOT RUN. Every fixed bug gets a test that fails without the fix.
- Never enter passwords. The owner signs in. Tests on the hosted database use the owner's test account, labelled entries, and clean up. Categories cannot be deleted, so do not create test categories there.
- Reply in plain language, short, with clear next steps.

## 3. What works today

Email and Google sign-in; Overview, Transactions, Budgets, Insights, Data (CSV and JSON export), Settings; users' own categories. The layout works at 375 px without sideways scrolling. A bottom bar has Home, Txns, Add, Budgets and More; More leads to Insights, Data and Settings.

Reliability rules already in the code, which mobile work must keep:

| Rule | Where |
|---|---|
| Reads retry for up to 90 s; writes are never repeated automatically | `frontend/src/services/retry.ts`, `http.ts` |
| Each entry has one id until its save is confirmed, so saving again cannot duplicate it | `frontend/src/hooks/useTransactions.ts` |
| Loaded figures stay on screen when a refresh fails | same, `SyncNotice.tsx` |
| A sign-in renewal keeps the screen; another user or sign-out clears everything at once | `frontend/src/auth/useBackendIdentity.ts` |
| Money is exact: integer paise in the interface, decimal text in the API | `frontend/src/utils/money.ts` |

## 4. Agreed next steps

The owner agreed to both on 2026-12-25. Show a short plan before building each.

### Step 1: installable app (T-014)

Goal: a home-screen icon, full-screen opening and a clear offline screen. **No financial data stored on the phone** (roadmap rule).

Not there yet: web app manifest, service worker, app icons, `theme-color`, Apple touch icon. `frontend/index.html` has only a favicon and a viewport tag.

Know before starting:

- **Icon:** `frontend/public/favicon.svg` is a purple lightning mark that does not match the app's look. Ask the owner about the Trakoria icon first.
- **Colours:** background `#0B0D10`, cards `#111317`, text `#ECEAE4`, green `#4ADE80`, monospace font.
- **Service worker:** cache only the built app files. Never cache `/api/`, Supabase calls or any response with user data.
- **Missing files look like success:** `_redirects` answers every unknown path with `index.html` and status 200. Check that `sw.js` and the manifest arrive with the right content type.
- **Caching:** `sw.js` must not be cached for long. Only `/assets/*` has the one-year rule in `_headers`.
- **Updates:** a new release must reach installed apps. Never reload while someone is typing an entry.
- **Security header:** the content policy allows only our own files, which covers a manifest and service worker from our own address. A plug-in that adds an inline script would be blocked.
- **Google sign-in** leaves the app and returns to `/auth/callback`. Test it from the installed app on a real Android phone. iPhone behaves differently; state what was tested.
- Safe-area space for the bottom bar exists in the code, but `viewport-fit=cover` is not set.

Done when: installs on Android, opens full-screen, both sign-ins work, offline shows a clear message, updates arrive, nothing financial is in browser caches, and the existing tests still pass.

### Step 2: free API host without the 15-minute sleep (BUG-030)

Render sleeps after 15 minutes. Waking took 16 to 29 s when measured and sometimes answers 429 or 502. The app now waits, but a phone app will feel slow.

Leading candidate: Cloudflare Workers Free. **A trial, not an approved move.** Findings from official pages on 2026-12-24 (check again):

- 100,000 requests a day, 10 ms processing per request, 50 outgoing calls per request.
- Python and FastAPI are supported, but threads are not, and `PyJWT` was not on the package list. The API uses threads for parallel reads (`backend/postgres/financial.py`).
- 1,000 transactions took about 6.5 ms on the owner's PC, so the limit is tight.
- No commercial restriction was found. Vercel's free plan is for non-commercial use only.

Run any trial beside the current API with synthetic data. The security header lists the allowed API addresses, so a new address needs a site release.

### Later

T-017 Android app through Capacitor. Google Play registration has a one-time fee, which conflicts with the free-only rule until the owner decides.

## 5. Open items

| Item | State |
|---|---|
| Live check after RC5, signed in: email, Google, a real phone, first visit after 15 idle minutes | **NOT RUN**; owner to do |
| Adding a brand-new category on the hosted project | NOT RUN by the engineer |
| T-013 | HOLD, because of BUG-030 |
| Charter | Still PROPOSED. Corrections proposed on 2026-12-24 were never applied: sample-data wording, status labels, isolation tests, backups, regions, and one security sentence that could be read as "disable CSP". It also predates RC5 |
| Backups | None. Supabase Free has no automatic backups. Needed before a public launch |
| Not built | Account deletion, privacy policy, monitoring, automated CI |
| Known limits | Reloading the page after an unclear save forgets its id. JSON export omits unused categories |
| Small clean-up | `jspdf` packages and five old components are unused. A comment in `frontend/public/_headers` wrongly calls `trakoria-api-2` the live API |

## 6. Commands

From the `dev` folder, in PowerShell. Python is `C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe`.

| Check | Command | Last result |
|---|---|---|
| Backend | `& $py -m pytest -q -p no:cacheprovider backend/tests` | 472 passed, 38 skipped |
| Database contracts | `& $py -m pytest -q -p no:cacheprovider supabase/tests` | 121 passed |
| Real throwaway PostgreSQL | set `TRAKORIA_RUN_LOCAL_POSTGRES_TESTS=1` and `TRAKORIA_PG_BIN=C:\Program Files\PostgreSQL\18\bin`, then run `backend/tests/test_*_postgres.py` | 34 passed |
| Frontend, in `frontend` | `npx vitest run --shard=1/2`, then `--shard=2/2` | 172 + 269 passed |
| Lint, types, build, in `frontend` | `npx eslint .`, `npx tsc --noEmit -p .`, `npx vite build` | PASS |

- Run the two frontend parts one after the other. With several heavy jobs at once, tests hit their 5-second limit on this computer.
- The C: drive has about 13 GB free, so avoid Docker and Android emulators. Java 17 is installed; Android tools were not found on the path.
- The dev preview (https://dev.trakoria.pages.dev) shows the sign-in page, but nobody can use the app there: the live API accepts only the live site. For signed-in tests, run the site on port 5175 and the API on 8000 locally.
