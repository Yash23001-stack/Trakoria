# Development Log

> Current policy (2026-10-15): hosted Supabase is the only database/auth environment for normal development. Do not start local Supabase, PostgreSQL containers, or Docker, or run destructive Supabase CLI commands. Historical local setup/reset instructions and next steps below are superseded. Follow `STARTUP.md`; local integration checks are unavailable under this workflow.

## 2026-10-07

### T-001 Implementation Status

- Backend code was migrated into `backend/`.
- React frontend was migrated from JSX to TypeScript/TSX.
- Frontend structure was organized into `components/`, `pages/`, `layouts/`, `hooks/`, `services/`, `types/`, and `utils/`.
- V1 dashboard UX updates were implemented:
  - prominent `+ Add Txn` action
  - honest empty states
  - improved contrast
  - more consistent KPI hierarchy
  - clearer Import and Export sections
  - Indian currency formatting
- Initial Add Transaction UI was implemented for income and expense transactions with category, amount, date, and optional note.
- Supabase authentication and PostgreSQL were not implemented.
- Telegram support was preserved.

### T-001 Verification Status

- Frontend build passed.
- Frontend lint passed.
- TypeScript check passed.
- Backend compile/import checks passed.
- FastAPI `/api/data` startup/data check passed with the configured `.env` PIN.
- Manual browser click-through was not performed.
- A real Add Transaction submit against the user's live database was not performed.

### T-002 Test Structure And Coverage

- Frontend tests were added under `frontend/src/__tests__/`.
- Frontend test setup was added under `frontend/src/test/`.
- Backend tests were added under `tests/backend/`.
- Backend test configuration was added in `pytest.ini`.
- Backend tests use a per-test temporary SQLite database by monkeypatching `backend.db.DB_NAME`.
- The user's real `expenses.db` is not used or mutated by the backend tests.

### Tests Added

Frontend Add Transaction tests:

- Valid expense submission.
- Valid income submission.
- Missing amount validation.
- Invalid amount validation.
- Invalid date validation.
- Optional note submission.

Backend transaction API tests:

- Valid expense creation.
- Valid income creation.
- Missing amount rejection.
- Invalid amount rejection.
- Invalid type rejection.
- Invalid category rejection.
- Invalid date rejection.
- Optional note default behavior.
- Unauthorized transaction creation rejection.
- Isolated test database verification.

### Exact Test Results

- `npm test`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 6 passed (6)`.
- `pytest -q`
  - Result: passed.
  - Output summary: `9 passed in 0.15s`.
- `npm run lint`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `797 modules transformed`, `built in 577ms`.
- `npx tsc --noEmit`
  - Result: passed.
- `python -m compileall backend`
  - Result: passed.

### File Size And Responsibility Review

- Reviewed `frontend/src` and `backend` file sizes.
- `frontend/src/components/ActivitySidebar.tsx` had grown into multiple responsibilities: bot status, export/download logic, PDF generation, and live feed rendering.
- Split that area into focused files:
  - `frontend/src/components/activity/BotStatus.tsx`
  - `frontend/src/components/activity/DataOperations.tsx`
  - `frontend/src/components/activity/LiveFeed.tsx`
  - `frontend/src/components/activity/download.ts`
- Remaining larger files were reviewed and left intact because their responsibilities are still cohesive:
  - `frontend/src/components/MetricsGrid.tsx`
  - `frontend/src/components/AddTransactionPanel.tsx`
  - `frontend/src/components/ChartsGrid.tsx`

### Known Warnings And Unresolved Issues

- `npm install` reported audit findings: `1 moderate`, `5 high`.
- `npm run build` reports a Vite chunk-size warning because PDF/export dependencies create a large production chunk.
- The frontend does not currently expose a free-form category input, so invalid category behavior is covered by backend API tests rather than component tests.
- Manual browser QA was not performed in this pass.

## 2026-10-07 - T-001.2

### Objective

- Correct backend test placement after T-001.1.
- Verify the app starts locally with the real Vite and FastAPI development commands.
- Add a Windows startup helper.
- Review Vite alignment, test coverage, file responsibilities, and manual Add Transaction behavior.

### Problems Discovered

- Backend tests were in a top-level `tests/backend/` folder instead of `backend/tests/`.
- A stale Python process was listening on backend port `8000`, causing real HTTP requests to hang.
- A stale Node/Vite process was listening on frontend port `5175`, causing `npm run dev` to fail because Vite has `strictPort: true`.
- The isolated manual smoke database path failed when its parent `.trakoria` directory did not already exist.
- The first startup helper draft called `npm` from nested PowerShell, which resolved to `npm.ps1` and failed under the machine execution policy.

### Root Causes

- Startup was blocked by stale local dev processes occupying the expected ports.
- The backend had no configurable or directory-safe database path for isolated smoke runs.
- Windows PowerShell execution policy can block `npm.ps1`; startup scripts should call `npm.cmd`.

### Files Changed

- Moved backend tests into `backend/tests/`.
- Updated `pytest.ini` to discover `backend/tests`.
- Updated `backend/db.py` to support `TRAKORIA_DB_PATH` and create the configured database directory before connecting.
- Updated `frontend/src/services/api.ts` to support `VITE_API_BASE_URL` with the existing localhost fallback.
- Updated `frontend/src/components/AiInsights.tsx` to reuse centralized API configuration.
- Added frontend tests for invalid type/category UI constraints.
- Added `start-dev.ps1` and `start-dev.bat`.
- Updated `STARTUP.md` with Local Development Startup commands and ports.
- Updated `.gitignore` to ignore `.trakoria/` local smoke artifacts.

### Test Results

- `npm test`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 8 passed (8)`.
- `pytest -q`
  - Result: passed.
  - Output summary: `9 passed in 0.23s`.
- `npm run lint`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `797 modules transformed`, `built in 506ms`.
- `npx tsc --noEmit`
  - Result: passed.
- `python -m compileall backend`
  - Result: passed.

### Manual Runtime Verification

- Backend command verified:
  - `$env:TRAKORIA_DB_PATH='C:\ExpenseTracker\.trakoria\manual-smoke.db'; uvicorn backend.api:app --reload`
  - Backend started at `http://127.0.0.1:8000`.
- Frontend command verified:
  - `cd frontend`
  - `npm run dev`
  - Vite started at `http://localhost:5175`.
- Startup helper verified:
  - `.\start-dev.ps1 -UseSmokeDb`
  - Backend returned HTTP `200`.
  - Frontend returned HTTP `200`.
- Browser smoke verification was performed against `C:\ExpenseTracker\.trakoria\manual-smoke.db`, not the prototype `expenses.db`.
- Verified dashboard loads after PIN unlock.
- Verified Add Transaction UI is visible.
- Verified missing amount validation.
- Verified invalid amount validation.
- Verified invalid date validation by keyboard-clearing the native date input.
- Verified valid expense reaches backend and appears in the UI.
- Verified valid income reaches backend and appears in the UI.
- Verified real prototype database row count remained `96` after smoke testing.

### File Size And Responsibility Review

- Reviewed current frontend and backend file sizes.
- `ActivitySidebar` remains split into focused activity files from T-001.1.
- `DataOperations.tsx` is the largest focused logic file reviewed in this pass; it is cohesive around import/export operations and was not split further.
- `AddTransactionPanel.tsx`, `api.py`, and `schemas.py` were reviewed and left intact.
- No unrelated refactoring was performed.

### Known Warnings

- `npm run build` still reports a Vite chunk-size warning caused by PDF/export dependencies.
- npm audit findings remain present from earlier installs: `1 moderate`, `5 high`.
- Wildcard CORS remains prototype technical debt.

### Deferred Issues

- No Supabase/PostgreSQL migration started.
- Add Transaction edit/delete refinements are still future work.
- The startup helper starts hidden local processes and prints PIDs/log paths; a richer process manager was intentionally not introduced.

## 2026-10-07 - T-002

### Objective

- Establish the V1 Supabase/PostgreSQL database foundation without migrating the current SQLite application.
- Preserve the working React + TypeScript + Vite frontend and FastAPI + SQLite prototype backend.
- Create reproducible migration files, RLS policy design, configuration placeholders, and foundation tests.

### Current Architecture Discovered

- Frontend: React 19 + TypeScript + Vite + Tailwind, with API calls centralized in `frontend/src/services/api.ts`.
- Backend: FastAPI/Python, still using the SQLite prototype through `backend/db.py`.
- Current API: global PIN via `x-pin`, `/api/data`, `/api/transactions`, `/api/export`, and `/api/backup`.
- Current data model: SQLite `txns` table with integer `id`, text date/category/type, real amount, note, chat_id, and created_at.
- Tests: frontend tests under `frontend/src/__tests__`; backend tests under `backend/tests`.

### Schema Decisions

- Supabase Auth's `auth.users(id)` is the identity source.
- Application tables use UUID primary keys.
- `categories`, `transactions`, and `budgets` have `user_id uuid not null references auth.users(id) on delete cascade`.
- Money uses `numeric(12, 2)` with `amount > 0`; no `float` or `real`.
- Currency is stored as uppercase `char(3)` defaulting to `INR`.
- Transaction/category type is constrained to `income` or `expense`.
- Budget period is constrained to `weekly`, `monthly`, `yearly`, or `custom`.
- Historical transaction dates use `transaction_date date not null`.
- Timestamps use `timestamptz not null default now()`, with update triggers.
- Category names are unique per user and type through a lowercased unique index.

### Category Decisions

- Default categories are copied into each user's account when their Supabase Auth user is created.
- Income defaults: Salary, Bonus, Extra Income.
- Expense defaults: Food, Drink, Petrol, Travel, Shopping, Bills, Rent, Entertainment, Health, Other.
- This choice keeps ownership simple under RLS and allows future per-user customization.
- Transaction categories use `on delete restrict` so historical transactions are not orphaned.
- Budget categories use `on delete cascade` because budgets are category-specific configuration.

### Security And RLS Decisions

- RLS is enabled on `categories`, `transactions`, and `budgets`.
- SELECT policies use `user_id = auth.uid()`.
- INSERT policies use `with check (user_id = auth.uid())`.
- UPDATE policies use both `using (user_id = auth.uid())` and `with check (user_id = auth.uid())`.
- DELETE policies use `user_id = auth.uid()`.
- Client-supplied `user_id` cannot bypass ownership checks because policies compare to authenticated identity.
- Trigger guards ensure transaction and budget category ownership matches the row owner.
- Trigger guards ensure transaction type matches category type and budgets attach only to expense categories.

### Files Added Or Changed

- Added `supabase/migrations/001_initial_schema.sql`.
- Added `backend/config.py`.
- Added `backend/postgres/__init__.py`.
- Added `backend/postgres/connection.py`.
- Added `backend/tests/test_supabase_foundation.py`.
- Added `.env.example`.
- Updated `.gitignore`.
- Updated `STARTUP.md`.
- Updated `docs/progress/DEVELOPMENT_LOG.md`.

### Migration Status

- Migration file exists and is the reproducible source of truth for the V1 foundation schema.
- Migration includes tables, constraints, indexes, triggers, default-category seeding, RLS enablement, and CRUD policies.
- Migration was statically validated by tests.
- Migration was not executed against a live Supabase/PostgreSQL instance in this task.

### Tests Performed

- `npm test`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 8 passed (8)`.
- `npm run lint`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `797 modules transformed`, `built in 500ms`.
- `npx tsc --noEmit`
  - Result: passed.
- `pytest -q`
  - Result: passed.
  - Output summary: `21 passed in 0.23s`.
- `python -m compileall backend`
  - Result: passed.

### Existing Application Regression

- `.\start-dev.ps1 -UseSmokeDb` started backend and frontend.
- Backend smoke request returned HTTP `200`.
- Frontend smoke request returned HTTP `200`.
- Current SQLite API and Add Transaction tests continue to pass.

### Known Limitations

- RLS behavior was validated by migration inspection tests only, not by executing against PostgreSQL/Supabase.
- No Supabase credentials were configured or used.
- No current SQLite endpoint was migrated to PostgreSQL.
- No frontend Supabase client/auth UI was implemented.

### Deferred Work

- Execute migrations against a local Supabase or isolated PostgreSQL test database.
- Add live RLS tests that authenticate as User A and User B.
- Implement Supabase Auth integration.
- Migrate transaction APIs from SQLite to PostgreSQL in a later approved task.
- Migrate existing SQLite data in a later approved task.

## 2026-10-07 - T-002.1

### Objective

- Set up the local Supabase CLI/project environment only.
- Do not connect to or mutate the hosted Trakoria Supabase project.
- Preserve the current FastAPI + SQLite prototype application.

### Environment Discovered

- Node.js: `v24.13.0`.
- npm: `11.6.2`.
- Python: `3.11.9`.
- Docker CLI: installed, `Docker version 29.7.2, build a7dcaa6`.
- Docker daemon/Desktop: not reachable from the CLI.
- Docker warning observed: `Error loading config file: open C:\Users\Admin\.docker\config.json: Access is denied.`
- Supabase CLI before setup: not available on PATH.
- Supabase CLI after setup: project-local `npx supabase --version` reports `2.120.0`.

### CLI Status

- Added the official Supabase CLI as a root npm dev dependency.
- Verified the CLI with `npx supabase --version`.
- The CLI writes cache/telemetry under `C:\Users\Admin\.supabase`; sandboxed CLI runs needed normal user-profile access.

### Docker Status

- Docker is installed but not running or not accessible.
- `docker info --format '{{json .ServerVersion}}'` failed because the Docker named pipe was unavailable.
- Local Supabase was not started because Docker was not ready.

### Changes Made

- Installed project-local Supabase CLI dependency.
- Created `supabase/config.toml` using `npx supabase init --yes`.
- Preserved `supabase/migrations/001_initial_schema.sql`.
- Updated `.gitignore` to ignore root `node_modules/` for future generated dependency artifacts.
- Updated `STARTUP.md` with local Supabase setup commands and expected local ports.

### Commands Executed

- `node --version` -> `v24.13.0`.
- `npm --version` -> `11.6.2`.
- `python --version` -> `Python 3.11.9`.
- `docker --version` -> installed, with Docker config access warning.
- `docker info --format '{{json .ServerVersion}}'` -> failed; Docker daemon not reachable.
- `supabase --version` -> failed; CLI not on PATH.
- `npm install -D supabase` -> succeeded, with `1 moderate severity vulnerability`.
- `npx supabase --version` -> `2.120.0`.
- `npx supabase init --yes` -> `Finished supabase init.`

### Test Results

- `npm test`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 8 passed (8)`.
- `npm run lint`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `797 modules transformed`, built in `1.05s`.
  - Warning: Vite chunk-size warning remains.
- `npx tsc --noEmit`
  - Result: passed.
- `pytest -q`
  - Result: passed.
  - Output summary: `21 passed in 0.30s`.
- `python -m compileall backend`
  - Result: passed.

### Existing Application Regression

- `.\start-dev.ps1 -UseSmokeDb` launched backend and frontend using the isolated smoke database at `.trakoria/dev-smoke.db`.
- Frontend smoke request to `http://localhost:5175/` returned HTTP `200`.
- Backend smoke request to `http://127.0.0.1:8000/api/data` returned HTTP `200` when called with the configured local PIN without printing the PIN value.
- The SQLite prototype was not migrated.

### Blockers

- Local Supabase stack could not be started because Docker Desktop/daemon was not reachable.
- A pre-existing/inaccessible listener remained reported on `127.0.0.1:8000` as PID `3296`; the startup helper still launched and verified successfully, but that local port state should be cleaned up if it reappears.

### Next Step

- Start Docker Desktop and fix access to `C:\Users\Admin\.docker\config.json` if needed.
- Then run `npx supabase start` from the repository root.
- The next task should execute and validate migrations only against the local Supabase stack, not the hosted project.

## 2026-10-10 - T-002.2

### Objective

- Complete local PostgreSQL/Supabase verification for the V1 foundation schema.
- Exercise RLS as authenticated Supabase users, not as the privileged `postgres` role.
- Preserve the current SQLite prototype and avoid hosted production data.

### Scope

- Added isolated local Supabase/PostgREST integration tests in `backend/tests/test_supabase_rls_integration.py`.
- Tests create disposable Supabase Auth users through the local Auth API.
- Tests use the users' issued access tokens for all RLS assertions against `categories`, `transactions`, and `budgets`.
- Tests use the local service-role key only for cleanup of disposable public rows and Auth users.
- No login UI, production migration, deployment, or SQLite API migration was implemented.

### RLS Coverage Added

- User A can read their own rows.
- User A cannot read User B's rows.
- User A cannot delete User B's rows.
- User A cannot insert rows with User B's `user_id`.
- User A cannot update their own rows to transfer ownership to User B.
- User A cannot modify User B's rows.
- The same ownership checks are covered for `categories`, `transactions`, and `budgets`.

### Local Migration And Supabase Verification

- `npx supabase status -o env`
  - Result: passed.
  - Local API URL: `http://127.0.0.1:56000`.
  - Local DB URL: `postgresql://postgres:postgres@127.0.0.1:56001/postgres`.
  - Note: `supabase_imgproxy_ExpenseTracker` and `supabase_pooler_ExpenseTracker` were reported stopped, but the API/Auth/PostgREST/database services needed for this task were available.
- `npx supabase db reset`
  - Result: passed.
  - Output included `Applying migration 001_initial_schema.sql`.
  - Output warning: `no files matched pattern: supabase/seed.sql`.
  - Completed with `Finished supabase db reset on branch main.`
- `pytest -q backend\tests\test_supabase_rls_integration.py` after reset
  - Result: passed.
  - Output summary: `3 passed in 1.15s`.

### Test Results

- `pytest -q backend\tests\test_supabase_rls_integration.py`
  - Result: passed.
  - Output summary before reset: `3 passed in 1.48s`.
- `pytest -q`
  - Result: passed.
  - Output summary: `24 passed in 1.50s`.
- `python -m compileall backend`
  - Result: passed.
  - Output included compilation of `backend\tests\test_supabase_rls_integration.py`.
- `npm test` from `frontend/`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 8 passed (8)`.
- `npm run lint` from `frontend/`
  - Result: passed.
- `npx tsc --noEmit` from `frontend/`
  - Result: passed.
- `npm run build` from `frontend/`
  - Result: passed.
  - Output summary: `797 modules transformed`, built in `556ms`.
  - Warning: Vite chunk-size warning remains for the large PDF/export production chunk.

### Warnings And Limitations

- Integration tests intentionally require local Supabase credentials through `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` or the matching `LOCAL_SUPABASE_*` variables; otherwise they skip instead of touching any hosted project.
- The local Supabase database was reset for migration reproducibility verification, so only disposable local data should be kept there.
- The command sandbox helper failed before launching normal commands in this environment, so verification commands were run with approved escalated execution. This did not require changes to application code.
- Hosted Supabase was not contacted.

### Readiness Assessment

- Schema migration reproducibility is verified against local Supabase via `npx supabase db reset`.
- Authenticated cross-user RLS isolation is verified against local Supabase for `categories`, `transactions`, and `budgets`.
- T-002 can be treated as READY for the local foundation scope; application-level Supabase Auth wiring and migration away from SQLite remain future tasks.

## 2026-10-10 - T-003.1

### Objective

- Add only the frontend Supabase client and configuration foundation for future authentication work.
- Preserve the existing PIN-based SQLite dashboard and FastAPI API behavior.
- Do not implement login/signup UI, OAuth callback behavior, backend JWT verification, transaction CRUD migration, database migration, hosted settings changes, or deployment.

### Scope

- Added `@supabase/supabase-js` to the frontend package manifest and lockfile.
- Added a focused browser Supabase client module at `frontend/src/services/supabase.ts`.
- The client reads only public Vite variables:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_PUBLISHABLE_KEY`
  - `VITE_SUPABASE_ANON_KEY`
- The client prefers the publishable key and supports the anonymous key name for compatibility.
- The client validates missing and placeholder values when client creation/config resolution is requested.
- The existing application does not import the Supabase client yet, so the current PIN unlock and SQLite dashboard remain unchanged.
- Updated `.env.example` with placeholder-only public frontend Supabase values and the local callback URL.
- Updated `.gitignore` so `.env.example` can be tracked while real `.env` files remain ignored.
- Corrected local Supabase documentation in `STARTUP.md` to the custom ports from `supabase/config.toml`.
- Updated local `supabase/config.toml` redirect settings to match the Vite frontend:
  - Site URL: `http://localhost:5175`
  - Callback allow-list URL: `http://localhost:5175/auth/callback`
- No hosted Supabase project settings were changed or guessed.

### Tests Added

- Added `frontend/src/__tests__/services/supabase.test.ts`.
- Coverage includes:
  - Reading public Supabase URL and publishable key from Vite-style env.
  - Fallback to `VITE_SUPABASE_ANON_KEY` when publishable key is absent.
  - Rejection of missing or placeholder configuration.
  - Initialization options for browser session persistence and OAuth URL detection.

### Test Results

- `npm test` from `frontend/`
  - Result: passed.
  - Output summary: `Test Files 2 passed (2)`, `Tests 12 passed (12)`.
- `npm run lint` from `frontend/`
  - Result: passed.
- `npx tsc --noEmit` from `frontend/`
  - Result: passed.
- `npm run build` from `frontend/`
  - Result: passed.
  - Output summary: `797 modules transformed`, built in `847ms`.
  - Warning: Vite chunk-size warning remains for the large PDF/export production chunk.
- `pytest -q`
  - Result: passed.
  - Output summary: `21 passed, 3 skipped in 0.25s`.
  - Skips: local Supabase RLS integration tests skipped because this run did not set local Supabase credentials.
- `python -m compileall backend`
  - Result: passed.

### Security Notes

- No service-role key, JWT signing secret, OAuth client secret, database URL, or database password was added to frontend code.
- No `.env` file was committed or printed.
- Hosted Supabase and hosted production data were not contacted.
- The local callback URL is documented and configured only for local development.

### Remaining Configuration Questions

- Hosted frontend callback URL is still unresolved and must be configured deliberately once the deployment domain is chosen.
- T-003.2 still needs the AuthProvider/session layer and UI flow; this task only created the client/config foundation.

## 2026-10-10 - T-003.2

### Objective

- Implement the frontend Supabase authentication layer on top of the T-003.1 browser client.
- Preserve the existing PIN-based SQLite dashboard and backend API behavior.
- Do not implement backend JWT verification, transaction migration, database migration, hosted Supabase setting changes, or deployment.

### Scope

- Added an `AuthProvider` with Supabase session restoration, user/session/loading/error state, auth-state subscription, subscription cleanup, sign-up, sign-in, Google OAuth initiation, and sign-out.
- Added `useAuth` and auth context helpers in focused files under `frontend/src/auth/`.
- Added an accessible `AuthPanel` for email/password sign-up, email/password sign-in, Google OAuth initiation, loading/disabled states, validation errors, and provider errors.
- Added a minimal `/auth/callback` path switch in `App.tsx` without introducing a router dependency.
- Added `AuthCallbackPage` to show Supabase callback errors and return to `/` after a restored session.
- Kept the existing PIN gate and SQLite dashboard in place after Supabase authentication; Supabase frontend session state is not treated as backend authorization.
- Added a Supabase sign-out control to the PIN screen so a Supabase-authenticated user can leave before unlocking the legacy dashboard.

### Tests Added

- Added `frontend/src/__tests__/auth/AuthProvider.test.tsx`.
- Added `frontend/src/__tests__/components/AuthPanel.test.tsx`.
- Added `frontend/src/__tests__/pages/AuthCallbackPage.test.tsx`.
- Coverage includes:
  - Session restoration.
  - Null/expired session handling.
  - Auth-state subscription cleanup.
  - Logout.
  - Email/password sign-in.
  - Email/password sign-up.
  - Validation errors before submission.
  - Google OAuth initiation with `http://localhost:5175/auth/callback`.
  - OAuth callback error rendering.
  - Successful callback session restoration and return to `/`.

### Test Results

- `npm test` from `frontend/`
  - Result: passed.
  - Output summary: `Test Files 5 passed (5)`, `Tests 23 passed (23)`.
- `npm run lint` from `frontend/`
  - Result: passed.
- `npx tsc --noEmit` from `frontend/`
  - Result: passed.
- `npm run build` from `frontend/`
  - Result: passed.
  - Output summary: `846 modules transformed`, built in `712ms`.
  - Warning: Vite chunk-size warning remains; main app chunk is now `1,210.34 kB` minified because the frontend auth SDK is included.
- `pytest -q`
  - Result: passed.
  - Output summary: `21 passed, 3 skipped in 0.17s`.
  - Skips: local Supabase RLS integration tests skipped because this run did not set local Supabase credentials.
- `python -m compileall backend`
  - Result: passed.

### Security And Compatibility Notes

- No service-role key, JWT signing secret, OAuth client secret, database URL, database password, access token, or refresh token was added to frontend application code.
- Tests use redacted dummy token strings only.
- No tokens, passwords, or secrets are logged.
- Supabase Auth is not connected to the existing shared SQLite financial endpoints.
- The legacy `x-pin` backend API behavior remains unchanged.
- Hosted Supabase and hosted production data were not contacted.
- Live Google OAuth was not browser-verified in this task.

### Remaining Configuration Requirements

- Hosted frontend callback URL is still unresolved and must be configured deliberately once the deployment domain is chosen.
- Backend JWT verification and transaction API authorization remain future T-003 work.

## 2026-10-11 - T-003.2 Review Fix

### Objective

- Investigate and resolve the Supabase browser warning: `Multiple GoTrueClient instances detected in the same browser context`.
- Keep React StrictMode enabled.
- Preserve the existing Supabase environment-variable validation and supported publishable/anonymous key names.

### Investigation

- Reviewed `frontend/src/services/supabase.ts`, `frontend/src/auth/AuthProvider.tsx`, `frontend/src/main.tsx`, and the relevant frontend tests.
- Confirmed that `frontend/src/main.tsx` wraps the app in `React.StrictMode`.
- Confirmed that `AuthProvider` creates the Supabase browser client inside a mount effect.
- In React development StrictMode, mount effects are intentionally run through a mount/cleanup/remount cycle, so the previous implementation could call `createSupabaseBrowserClient()` twice and create multiple Supabase clients in the same browser context.
- Checked production initialization paths with source search. The only application path creating the browser client is `AuthProvider`; no other production module directly calls `createClient` or `createSupabaseBrowserClient`.

### Cause

- Confirmed cause: repeated `AuthProvider` effect initialization under React StrictMode development lifecycle created more than one Supabase browser client because `createSupabaseBrowserClient()` returned a new client on every call.

### Changes Made

- Updated `frontend/src/services/supabase.ts` to cache a module-level Supabase browser client.
- Repeated initialization with the same normalized URL/key now reuses the existing client.
- Missing and placeholder URL/key validation still happens before client creation.
- If a client already exists and a later call uses a different normalized URL/key, the function throws a clear configuration-change error instead of silently reusing the old client.
- Added a guarded test-only cache reset helper for isolated service unit tests.
- Updated `frontend/src/__tests__/services/supabase.test.ts` to cover repeated initialization, `createClient` call count, normalized equivalent configuration reuse, placeholder rejection before creation, and configuration-change failure.

### Test Results

- `npm test -- --runInBand frontend/src/__tests__/services/supabase.test.ts frontend/src/__tests__/auth/AuthProvider.test.tsx`
  - Result: failed before running tests.
  - Reason: Vitest does not support the Jest-style `--runInBand` option.
- `npm test -- frontend/src/__tests__/services/supabase.test.ts frontend/src/__tests__/auth/AuthProvider.test.tsx`
  - Result: failed before running tests.
  - Reason: filter paths were passed relative to the repository root while the command ran from `frontend/`.
- `npm test -- src/__tests__/services/supabase.test.ts src/__tests__/auth/AuthProvider.test.tsx`
  - Result: passed.
  - Output summary: `Test Files 2 passed (2)`, `Tests 13 passed (13)`.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 5 passed (5)`, `Tests 27 passed (27)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `846 modules transformed`, built in `1.95s`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,210.73 kB` minified.

### Known Limitations

- Browser verification of the warning was not performed in this pass.
- Hosted Supabase and real financial databases were not contacted.

## 2026-10-11 - T-003.2 Callback Redirect Fix

### Objective

- Fix the Google OAuth callback page getting stuck on `Session restored. Redirecting...`.
- Preserve existing email/password, Google OAuth initiation, PIN gate, and transaction behavior.
- Do not modify database migrations.

### Investigation

- Reviewed `frontend/src/App.tsx`, `frontend/src/pages/AuthCallbackPage.tsx`, and `frontend/src/__tests__/pages/AuthCallbackPage.test.tsx`.
- Confirmed `AppRoutes` chooses the callback view from `window.location.pathname`.
- Confirmed the previous callback success path used `window.history.replaceState(null, '', '/')` plus a synthetic `popstate` event.
- Because the app does not subscribe route state to browser history changes, manual history mutation does not guarantee `AppRoutes` rerenders, leaving `AuthCallbackPage` visible.

### Changes Made

- Updated `AuthCallbackPage` to request a real browser redirect to `/` after loading completes with a restored Supabase session and no callback error.
- The production default redirect uses `window.location.replace('/')`, so a successful callback reloads the app at the root route where Supabase can restore the persisted session.
- Kept guards so the page does not redirect while loading, without a session, or when a callback error is present.
- Updated callback tests to verify successful session restoration requests a redirect, callback errors stay visible without redirecting, and missing restored sessions do not redirect.

### Test Results

- `npm test -- src/__tests__/pages/AuthCallbackPage.test.tsx`
  - Result: failed before assertions completed on the first attempt.
  - Reason: jsdom does not allow redefining `window.location.replace` with `vi.spyOn`.
- `npm test -- src/__tests__/pages/AuthCallbackPage.test.tsx`
  - Result: passed after using an injectable redirect function with the production default preserved.
  - Output summary: `Test Files 1 passed (1)`, `Tests 3 passed (3)`.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 5 passed (5)`, `Tests 28 passed (28)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `846 modules transformed`, built in `1.07s`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,210.76 kB` minified.

### Known Limitations

- Google OAuth was not fully browser-verified in this pass.
- The callback tests verify redirect behavior and session restoration handling only.

## 2026-10-11 - T-003.3 FastAPI JWT Verification

### Objective

- Add secure backend verification of Supabase access tokens.
- Keep the existing SQLite/PIN transaction flow working.
- Do not migrate transaction routes, change database schemas, modify RLS, or use service-role keys for browser authentication.

### Implementation

- Added `backend/auth.py` with:
  - reusable FastAPI bearer-token dependency;
  - Supabase JWT verifier using PyJWT and Supabase JWKS from the configured project URL;
  - signature, issuer, audience, expiration, and subject validation;
  - normalized authenticated identity model containing safe user fields only.
- Added `GET /api/auth/me` in `backend/api.py`.
  - Returns `user_id` from the verified token subject and optional token email.
  - Does not trust frontend-supplied user IDs.
- Extended `backend/config.py` with Supabase JWT audience configuration.
  - `SUPABASE_URL` drives issuer and JWKS URL derivation.
  - `SUPABASE_JWT_AUDIENCE` defaults to `authenticated`.
- Updated `.env.example` with `SUPABASE_JWT_AUDIENCE=authenticated`.
- Left all existing `x-pin` protected SQLite transaction, dashboard, export, and backup routes unchanged.

### Tests Added

- Added `backend/tests/test_auth_jwt.py`.
- Coverage includes:
  - valid RS256-signed token accepted through a mocked JWKS signing key;
  - wrong audience rejected;
  - wrong issuer rejected;
  - expired token rejected;
  - `/api/auth/me` returns only verified identity fields;
  - frontend-supplied identity headers do not affect authenticated identity;
  - missing, malformed, and invalid bearer tokens return `401`.

### Test Results

- `pytest -q backend\tests\test_auth_jwt.py`
  - Result: passed.
  - Output summary: `8 passed in 0.44s`.
- `pytest -q`
  - Result: passed.
  - Output summary: `29 passed, 3 skipped in 0.84s`.
  - Skips: local Supabase RLS integration tests skipped because local Supabase credentials were not provided for this run.
- `python -m compileall backend`
  - Result: passed.
  - Output included compilation of `backend\tests\test_auth_jwt.py`.
- `npm test` from `frontend/`
  - Result: passed.
  - Output summary: `Test Files 5 passed (5)`, `Tests 28 passed (28)`.

### Warnings And Limitations

- JWKS verification was unit-tested with a mocked JWKS signing key; no hosted Supabase or live local Supabase Auth integration test was performed in this pass.
- Browser verification was not performed.
- Transaction routes still use the legacy PIN flow by design for this ticket.
- Backend JWT verification requires `SUPABASE_URL` to match the issuing Supabase project and `SUPABASE_JWT_AUDIENCE` to match the expected token audience, defaulting to `authenticated`.

## 2026-10-11 - T-003.3 Security Review And Local Integration Readiness

### Objective

- Review the FastAPI Supabase JWT verification implementation for security and local integration readiness.
- Do not add product features, modify database migrations, RLS, transaction routes, or frontend behavior.

### Review Findings

- `backend/auth.py` verifies Supabase access tokens through PyJWT with a JWKS-derived signing key.
- JWT validation requires:
  - a valid signature;
  - issuer matching `${SUPABASE_URL}/auth/v1`;
  - audience matching `SUPABASE_JWT_AUDIENCE`, defaulting to `authenticated`;
  - a valid, unexpired `exp`;
  - a non-empty `sub`.
- Algorithm handling is explicit with `algorithms=["RS256", "ES256"]`; tokens using unexpected algorithms are rejected.
- JWKS lookup failures, including unknown `kid` and network/client failures represented by `PyJWKClientError`, fail closed as `401`.
- `GET /api/auth/me` returns identity only from verified token claims and does not use frontend-supplied user ID headers.
- Local and hosted configuration remain environment-driven through `SUPABASE_URL` and `SUPABASE_JWT_AUDIENCE`; no JWT secret, OAuth secret, service-role key, or hosted credential is embedded in source.
- Existing SQLite/PIN transaction endpoints remain unchanged and continue to use `x-pin`.
- Tests remain isolated. They use generated local keys, mocked JWKS behavior, and temporary SQLite databases through the existing test fixture.

### Test Coverage Added

- Extended `backend/tests/test_auth_jwt.py` to cover:
  - invalid signatures;
  - JWKS signing-key lookup failure/unknown `kid` behavior;
  - unexpected JWT algorithms;
  - expired bearer-token rejection at the `/api/auth/me` endpoint boundary.

### Test Results

- `pytest -q backend\tests\test_auth_jwt.py`
  - Result: passed.
  - Output summary: `12 passed in 0.59s`.
- `pytest -q`
  - Result: passed.
  - Output summary: `33 passed, 3 skipped in 1.30s`.
  - Skips: local Supabase RLS integration tests skipped because local Supabase credentials were not provided for this run.
- `python -m compileall backend`
  - Result: passed.
  - Output included compilation of `backend\tests\test_auth_jwt.py`.
- `npm test` from `frontend/`
  - Result: passed.
  - Output summary: `Test Files 5 passed (5)`, `Tests 28 passed (28)`.

### Remaining Limitations

- Live local Supabase Auth/JWKS verification was not performed.
- Hosted Supabase verification was not performed.
- Browser verification was not performed.
- The current implementation is ready for local integration once local Supabase is running and `SUPABASE_URL` points at the local API URL that issued the token.

## 2026-10-11 - T-003.4 Authenticated Frontend-To-Backend Integration

### Objective

- Integrate the existing Supabase frontend session with protected FastAPI requests by sending the current access token as `Authorization: Bearer <token>`.
- Keep the existing SQLite/PIN dashboard and transaction flow unchanged.
- Do not migrate transaction CRUD or modify database behavior.

### Inspection Summary

- Existing frontend backend calls are centralized in `frontend/src/services/api.ts`.
- Existing dashboard, transaction, export, and backup requests use the legacy `x-pin` header.
- Supabase session state is restored and exposed through `AuthProvider` and `useAuth`.
- Backend JWT verification is available through `GET /api/auth/me`.
- No existing frontend helper used bearer authentication before this task.

### Changes Made

- Added `fetchAuthenticatedIdentity()` in `frontend/src/services/api.ts`.
  - Sends `Authorization: Bearer <access_token>` only to `GET /api/auth/me`.
  - Rejects missing or blank tokens before making a request.
  - Maps backend `401` responses to a predictable frontend auth error.
  - Does not log tokens or response headers.
- Extended the auth context with `verifyBackendIdentity()`.
- Wired `AuthProvider` to call `fetchAuthenticatedIdentity(session?.access_token)` using the current Supabase session.
- Left existing PIN-based helpers and SQLite-backed transaction/dashboard/export/backup flows unchanged.

### Tests Added Or Updated

- Added `frontend/src/__tests__/services/api.test.ts`.
- Updated `frontend/src/__tests__/auth/AuthProvider.test.tsx`.
- Coverage includes:
  - bearer token attached to protected `/api/auth/me` requests;
  - missing session token does not call `fetch`;
  - `401` handling;
  - tokens are not logged on failure;
  - legacy dashboard requests still send `x-pin` and no `Authorization` header;
  - `AuthProvider` uses the current Supabase access token when verifying backend identity.

### Test Results

- `npm test -- src/__tests__/services/api.test.ts src/__tests__/auth/AuthProvider.test.tsx`
  - Result: passed.
  - Output summary: `Test Files 2 passed (2)`, `Tests 11 passed (11)`.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 6 passed (6)`, `Tests 34 passed (34)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `846 modules transformed`, built in `1.17s`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,211.19 kB` minified.
- `pytest -q`
  - Result: passed.
  - Output summary: `33 passed, 3 skipped in 0.68s`.
  - Skips: local Supabase RLS integration tests skipped because local Supabase credentials were not provided for this run.
- `python -m compileall backend`
  - Result: passed.

### Warnings And Limitations

- Backend files were not modified for T-003.4; backend tests and compile checks were rerun because the working tree still contains uncommitted backend JWT changes from T-003.3.
- Browser verification was not performed.
- Live local or hosted Supabase integration verification was not performed.
- This does not approve or migrate transaction APIs to bearer authentication; legacy SQLite transaction requests still use the PIN flow.

## 2026-10-11 - T-003.4 Security Investigation And Corrective Plan

### Objective

- Investigate why `GET /api/auth/me` is not requested during sign-in or session restoration.
- Investigate why switching Supabase accounts can still show an existing PIN/lock state and legacy SQLite expenses.
- Do not implement fixes, migrate data, modify schemas, reset/delete financial data, or expose PINs/tokens.

### Investigation Performed

- Inspected `frontend/src/auth/AuthProvider.tsx`, `frontend/src/auth/auth-context.ts`, `frontend/src/services/api.ts`, `frontend/src/App.tsx`, `frontend/src/hooks/useTransactions.ts`, `backend/api.py`, and `backend/db.py`.
- Searched the codebase for `verifyBackendIdentity`, `fetchAuthenticatedIdentity`, `/api/auth/me`, `ledger_pin`, `localStorage`, `x-pin`, `/api/data`, and transaction request paths.
- Did not run browser verification.
- Did not run tests in this investigation pass.
- Did not inspect, print, or modify real financial rows.

### Findings

- `verifyBackendIdentity()` is exposed by `AuthProvider`, but no production component or effect calls it.
- The only current caller of `verifyBackendIdentity()` is a frontend test probe.
- Therefore `/api/auth/me` is not expected to appear in Chrome Network during sign-in or session restoration.
- `fetchAuthenticatedIdentity()` correctly targets `/api/auth/me`, but it is dormant until a caller invokes `verifyBackendIdentity()`.
- The legacy dashboard PIN is initialized from browser `localStorage.getItem('ledger_pin')`.
- Successful PIN unlock writes the PIN back to `localStorage` under the global `ledger_pin` key.
- This key is not scoped by Supabase user ID or email.
- `handleLogout()` clears `ledger_pin`, `pin`, and local authenticated state, then calls Supabase `signOut()`.
- Switching Supabase accounts without first using that app logout path can leave the old global `ledger_pin` value available in the same browser profile.
- `useTransactions(pin)` loads dashboard data through `fetchDashboardData(pin)`.
- `fetchDashboardData()` calls `/api/data` with only the `x-pin` header.
- Backend `/api/data` uses only `Depends(verify_pin)` and then returns `db.all_rows()`.
- `db.all_rows()` selects all SQLite rows ordered by date/id and does not filter by Supabase user, email, session, or owner.
- The SQLite `txns` table has `chat_id`, but no Supabase `user_id`, and `/api/data` does not filter by `chat_id`.

### Root Cause

- Missing identity request: no production code calls `verifyBackendIdentity()` after Supabase sign-in, OAuth callback restoration, or session restoration.
- Cross-account expense visibility: the current dashboard remains a shared legacy SQLite/PIN flow. Supabase identity gates access to the app shell, but the financial data request is authorized only by the global PIN and returns all SQLite rows. This is legacy shared-data behavior, not per-user isolation.
- The observed PIN/lock-code carryover is consistent with the global `localStorage` key `ledger_pin`, which is not tied to the active Supabase account.

### Security Boundary

- Supabase Auth currently identifies the signed-in frontend user.
- `GET /api/auth/me` can verify a bearer token on the backend, but the frontend does not yet call it automatically.
- Legacy SQLite dashboard data is not isolated by Supabase identity.
- Legacy transaction/dashboard/export/backup endpoints still trust the PIN boundary, not the Supabase JWT boundary.
- PostgreSQL tables and RLS are the intended per-user isolation target, but transaction CRUD has not yet been migrated there.

### Corrective Plan For Review

- Add an explicit production call to `verifyBackendIdentity()` after Supabase session restoration and auth-state changes, or in the app gate immediately after `session` becomes available.
- Store verified backend identity in auth context or a small identity state hook.
- On Supabase account change, clear legacy PIN-authenticated UI state and require PIN unlock again.
- Scope any cached legacy PIN state by verified Supabase user ID if legacy PIN persistence remains temporarily necessary.
- Keep `/api/data` and transaction routes PIN-based until the PostgreSQL/RLS migration ticket; do not imply SQLite is user-isolated.

### Tests Required Before Approval

- AuthProvider or app-gate test proving `/api/auth/me` is requested after session restoration.
- Auth-state-change test proving `/api/auth/me` is requested when a user signs in.
- Account-switching test proving previous PIN/authenticated dashboard state is cleared when Supabase user identity changes.
- Regression test proving no bearer token is sent to legacy `/api/data` until transaction routes are deliberately migrated.
- Legacy PIN regression test proving the current SQLite/PIN flow still works for the intended prototype scope.

### Recommended Next Ticket

- T-004: authenticated PostgreSQL transaction CRUD with Supabase user ownership and RLS-backed isolation.
- Scope should include replacing SQLite dashboard reads/writes with user-scoped PostgreSQL queries, removing global PIN authorization from financial data access, and testing cross-user isolation end to end.

## 2026-10-11 - T-003.5 Temporary Containment Of Shared SQLite Financial Access

### Objective

- Implement the smallest safe temporary containment so Supabase-authenticated accounts cannot access shared SQLite financial data through the application while user-owned storage is unfinished.
- Preserve existing SQLite records.
- Do not migrate transaction CRUD, modify schemas, reset/delete data, or connect Supabase Auth to shared SQLite as a substitute for ownership.

### Investigation

- Inspected dashboard loading and financial API paths:
  - `frontend/src/App.tsx`
  - `frontend/src/hooks/useTransactions.ts`
  - `frontend/src/services/api.ts`
  - `frontend/src/pages/DashboardPage.tsx`
  - `frontend/src/components/Header.tsx`
  - `frontend/src/components/ActivitySidebar.tsx`
  - `frontend/src/components/activity/DataOperations.tsx`
  - `frontend/src/components/AiInsights.tsx`
  - `backend/api.py`
  - `backend/db.py`
  - `backend/export.py`
  - `backend/bot.py`
- Confirmed the dashboard, transaction create/delete, CSV export, and SQLite backup paths all use the legacy PIN/API flow.
- Confirmed `/api/data` returns `db.all_rows()` and SQLite records are not Supabase-user-owned.
- Confirmed backup/export are alternate shared-data exfiltration paths and must be blocked with dashboard reads.

### Implementation

- Added a backend containment dependency in `backend/api.py` that returns `403` for shared SQLite financial access.
- Applied the containment dependency after PIN validation to:
  - `GET /api/data`
  - `POST /api/transactions`
  - `DELETE /api/transactions/{txn_id}`
  - `GET /api/export`
  - `GET /api/backup`
- Left `GET /api/auth/me` available for JWT identity verification.
- Updated frontend API helpers to surface a temporary-disabled error when legacy financial routes return `403`.
- Updated backend tests to assert blocked access and unchanged isolated test data.
- Updated frontend API tests to assert temporary-disabled handling.

### Access Paths Now Blocked

- Dashboard data retrieval through `/api/data`.
- Transaction creation through `/api/transactions`.
- Transaction deletion through `/api/transactions/{txn_id}`.
- Server CSV export through `/api/export`.
- SQLite database backup through `/api/backup`.

### Legacy Paths Remaining

- `GET /api/auth/me` remains available because it verifies Supabase JWT identity and does not expose financial rows.
- Direct non-HTTP code paths such as Telegram bot/database utilities were not changed in this ticket because the objective was application/API containment and no migration or bot redesign was requested.
- Existing SQLite records remain untouched.

### Test Results

- `pytest -q backend\tests\test_transactions_api.py`
  - Result: passed.
  - Output summary after final account-switching containment test: `7 passed in 0.16s`.
- `pytest -q`
  - Result: passed.
  - Output summary after final account-switching containment test: `31 passed, 3 skipped in 0.69s`.
  - Skips: local Supabase RLS integration tests skipped because local Supabase credentials were not provided for this run.
- `python -m compileall backend`
  - Result: passed.
  - Output included compilation of `backend\tests\test_transactions_api.py`.
- `npm test -- src/__tests__/services/api.test.ts`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 9 passed (9)`.
- `npm test`
  - Result: passed.
  - Output summary before the backend-only final test addition: `Test Files 6 passed (6)`, `Tests 38 passed (38)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `846 modules transformed`, built in `1.13s`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,211.46 kB` minified.

### Warnings And Limitations

- Browser verification was not performed.
- Live local or hosted Supabase integration verification was not performed.
- This is temporary containment, not per-user financial isolation.
- Financial dashboard access must remain blocked until transaction/dashboard CRUD uses authenticated, user-owned storage with RLS-backed isolation.
- Restoring financial dashboard access requires T-004 or equivalent work: PostgreSQL transaction CRUD, user ownership on all financial reads/writes, RLS enforcement, frontend/backend integration tests, and cross-user isolation verification.

## 2026-10-11 - T-003 Completion Attempt: Auth Lifecycle And Per-User Financial Isolation

### Objective

- Complete the remaining T-003 authentication, verified identity, account display, and per-user financial isolation work after T-003.5 containment.
- Preserve T-003.5 blocking of shared SQLite financial routes.
- Preserve existing SQLite records without assigning ownership or importing legacy data.

### Investigation

- Inspected the working tree before editing and confirmed prior T-003.3/T-003.4/T-003.5 changes were still uncommitted.
- Reviewed authentication provider state, backend JWT verification, `/api/auth/me`, legacy PIN/SQLite routes, frontend API helpers, dashboard data loading, transaction components, existing migrations/RLS tests, and the T-003.5 containment log.
- Confirmed the legacy SQLite financial API is still not user-owned and must stay blocked for app/API access.
- Confirmed the production auth lifecycle needed to invoke backend identity verification instead of exposing only a callable helper.

### Implementation

- Wired backend identity verification into the Supabase auth lifecycle:
  - Initial session restoration verifies `/api/auth/me`.
  - Auth state changes verify the new access token.
  - Logout and missing sessions clear verified identity.
  - Stale verification responses are ignored when the active account changes.
- Added authenticated identity state to the auth context: verified backend identity, identity loading, verified flag, and identity error.
- Added a compact account board showing the signed-in email, backend verification state, verification errors, and logout.
- Added authenticated PostgreSQL/PostgREST-backed financial API routes:
  - `GET /api/secure/data`
  - `POST /api/secure/transactions`
  - `PATCH /api/secure/transactions/{txn_id}`
  - `DELETE /api/secure/transactions/{txn_id}`
  - `GET /api/secure/export`
  - `GET /api/secure/backup`
- The secure backend financial client uses the verified user's access token with the Supabase anon key so PostgREST/RLS evaluates requests in the ordinary authenticated context.
- Transaction inserts derive `user_id` from the verified backend identity and ignore any client-supplied ownership value.
- Secure reads, writes, exports, and backups do not fall back to SQLite if PostgreSQL/PostgREST fails.
- Updated frontend financial loading to use the current Supabase access token and verified backend identity key.
- Cleared frontend financial state when the authenticated/verified user changes or disappears.
- Removed server backup/export UI paths that previously depended on shared SQLite routes; local in-memory export options remain.
- Kept T-003.5 legacy containment in place for:
  - `GET /api/data`
  - `POST /api/transactions`
  - `DELETE /api/transactions/{txn_id}`
  - `GET /api/export`
  - `GET /api/backup`

### Tests Added Or Updated

- Auth provider lifecycle tests for session restoration, sign-in verification, user switching, logout clearing, failed verification, stale verification response handling, and token header behavior.
- Account board tests for email display, verified/unverified state, verification errors, and logout.
- Frontend API tests for authenticated identity requests, missing-token behavior, 401 handling, token-safe logging behavior, secure financial bearer headers, and legacy PIN route preservation.
- Backend secure financial API tests using mocked PostgREST calls and synthetic users:
  - User-scoped dashboard reads.
  - Owner derivation on create while ignoring forged `user_id`.
  - RLS-context delete requests.
  - User-scoped exports.
  - No SQLite fallback when PostgREST fails.
- Legacy containment tests remain in place for valid-PIN denial and unchanged SQLite data.

### Validation Results

- `npx tsc --noEmit`
  - Initial result: failed with two TypeScript issues after changing transaction IDs to strings.
  - Fixes: updated auth callback test invocation typing and changed string-ID sort comparison in PDF export.
  - Final result: passed.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 7 passed (7)`, `Tests 45 passed (45)`.
- `npm run lint`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `847 modules transformed`, built in `673ms`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,210.84 kB` minified.
- `pytest -q`
  - Result: passed.
  - Output summary: `36 passed, 3 skipped in 1.04s`.
  - Skips: local Supabase RLS integration tests remain skipped because local Supabase credentials/environment were not provided for this run.
- `python -m compileall backend`
  - Result: passed.

### Security Notes

- Existing SQLite financial data was not deleted, modified, migrated, or assigned to any Supabase user.
- The secure PostgreSQL routes derive identity from verified JWTs, not frontend-supplied user IDs.
- The frontend sends bearer tokens only through Authorization headers for protected requests and does not log tokens.
- Backend tests mock PostgREST and do not require hosted Supabase credentials or a real financial database.
- The T-003.5 legacy SQLite routes remain blocked even with a valid PIN, so the application does not restore shared financial access through those endpoints.

### Remaining Limitations

- Browser verification with two real test accounts was not performed.
- Live hosted Supabase verification was not performed.
- Local Supabase RLS integration tests were skipped because the required local Supabase test environment was unavailable in this run.
- Because browser/live two-user verification is an explicit acceptance criterion, T-003 must remain incomplete until that verification is completed and recorded.

## 2026-10-11 - T-003 Final Security Audit And Verification Attempt

### Objective

- Audit the current T-003 implementation after the completion attempt.
- Run the available automated gates.
- Determine whether local PostgreSQL/RLS and browser two-account verification can be completed safely in this environment.

### Audit Findings

- Authentication path:
  - `AuthProvider` restores the Supabase session, listens for auth-state changes, verifies the backend identity through `/api/auth/me`, clears identity on logout/missing sessions, and ignores stale verification responses.
  - `/api/auth/me` depends on verified bearer JWTs and returns only safe identity fields.
- Active dashboard path:
  - `App` only renders the dashboard after a Supabase session and verified backend identity are available.
  - `useTransactions` loads financial data from `/api/secure/data` using the current access token and clears state when the identity key or token disappears.
- Active financial backend path:
  - Secure routes under `/api/secure/*` use `get_current_user`.
  - `backend/postgres/financial.py` calls Supabase REST/PostgREST with the verified user's bearer token and the public anon key, relying on ordinary authenticated RLS context.
  - Transaction create derives `user_id` from the verified backend identity and ignores client-supplied ownership.
  - Secure dashboard, export, and backup are based on PostgREST responses and do not fall back to SQLite.
- Legacy path:
  - The five T-003.5 shared SQLite API routes remain blocked after PIN validation.
  - The old `AiInsights` component still contains an `x-pin` request, but it is not imported or rendered by the active app.
  - `backend/bot.py` and `backend/export.py` still directly use SQLite utilities outside the active authenticated web/API dashboard path; these were not changed in this audit.

### Defect Fixed During Audit

- Found an active local PDF export label in `DataOperations` that hardcoded a previous account holder name and "Verified Offline".
- Fixed the PDF export to receive the current account email and verified state through the dashboard component path.
- Added a regression test proving the PDF export uses the current account email and no longer emits the hardcoded identity or offline verification label.

### Verification Results

- `pytest -q`
  - Result: passed.
  - Output summary: `36 passed, 3 skipped in 4.92s`.
- `python -m compileall backend`
  - Result: passed.
- `npm test -- src/__tests__/components/DataOperations.test.tsx`
  - Initial result: failed because the new test's `jsPDF` mock was not constructable.
  - Fix: changed the mock to a constructable mock implementation.
  - Final result: passed, `Test Files 1 passed (1)`, `Tests 1 passed (1)`.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 8 passed (8)`, `Tests 46 passed (46)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `847 modules transformed`, built in `1.51s`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,211.07 kB` minified.
- `python -m pytest -q backend\tests\test_supabase_foundation.py`
  - Result: passed.
  - Output summary: `12 passed in 0.03s`.
- `python -m pytest -q backend\tests\test_supabase_rls_integration.py -rs`
  - Result: skipped.
  - Output summary: `3 skipped in 0.02s`.
  - Skip reason: local Supabase RLS integration tests require `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- Local environment readiness checks:
  - `SUPABASE_URL`, `LOCAL_SUPABASE_URL`, `SUPABASE_ANON_KEY`, `LOCAL_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `LOCAL_SUPABASE_SERVICE_ROLE_KEY` were not configured.
  - `supabase --version` failed because the Supabase CLI is not installed.
  - `psql` was not found on PATH.

### PostgreSQL/RLS Verification Status

- Real PostgreSQL/RLS two-user verification was not completed.
- The blocker is missing isolated local Supabase configuration/tooling.
- Required setup before this can run safely:
  - Install or provide the Supabase CLI/local Supabase stack.
  - Apply the repository migrations to an isolated local Supabase database.
  - Configure local-only `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` or their `LOCAL_*` equivalents.
  - Run `backend\tests\test_supabase_rls_integration.py` against that isolated local instance.

### Browser Verification Status

- Browser two-account verification was not performed.
- It remains blocked until a safe local Supabase environment with dedicated synthetic accounts and test records is available.
- No hosted production database or real financial data was used.

### T-003 Status

- T-003 remains incomplete.
- Mocked and static automated tests pass, and the active code path is designed to use verified identity plus RLS-backed PostgREST access.
- The required live RLS and browser two-account verification have not run, so this audit does not mark T-003 complete.

## 2026-10-11 - T-003 Local Supabase Verification Environment Recovery

### Objective

- Recover and verify the isolated local Supabase environment needed for T-003 PostgreSQL/RLS integration tests.
- Use only synthetic test data.
- Do not connect to the hosted Supabase project or modify real financial records.

### Environment Checks

- Inspected:
  - `supabase/config.toml`
  - `supabase/migrations/001_initial_schema.sql`
  - `backend/tests/test_supabase_rls_integration.py`
  - `backend/tests/test_supabase_foundation.py`
  - `.env.example`
  - local `.env` variable names only, without printing values
  - `start-dev.ps1`
  - `STARTUP.md`
  - root `package.json`
- Confirmed configured local Supabase ports from `supabase/config.toml`:
  - API: `56000`
  - DB: `56001`
  - Shadow DB: `56002`
  - Pooler: `56003`, disabled
  - Studio: `56004`
  - SMTP UI: `56005`
  - Analytics: `56006`
- Confirmed `.env` is ignored by Git:
  - `git check-ignore -v .env`
  - Result: `.gitignore:21:.env .env`
- Local `.env` contained these relevant key names:
  - `APP_PIN`
  - `BOT_TOKEN`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_SECRET`
  - `SUPABASE_DATABASE_URL`
  - `SUPABASE_JWT_AUDIENCE`
  - `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` was not present in local `.env`; the local Supabase CLI status output provides `SERVICE_ROLE_KEY`.

### Tooling Checks

- `npx supabase --version`
  - Initial sandbox result: failed because the CLI tried to write telemetry under the user profile.
  - Escalated local tooling check result: passed, version `2.120.0`.
- `docker version`
  - Initial sandbox result: failed due Docker config/engine pipe permission.
  - Escalated local tooling check result: passed.
  - Docker Desktop: `4.90.0`.
  - Docker Engine: `29.7.2`.
- `docker ps --format "table {{.Names}}\t{{.Image}}\t{{.Ports}}"`
  - Result: local Supabase containers were already running for project `ExpenseTracker`.
  - Confirmed local containers exposed API `56000`, DB `56001`, Studio `56004`, SMTP UI `56005`, and analytics `56006`.
  - No hosted project connection was used.

### Skip Root Cause

- The RLS tests were skipped because they expect:
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
- `npx supabase status -o env` emits local names:
  - `API_URL`
  - `ANON_KEY`
  - `SERVICE_ROLE_KEY`
- The tests can run when those local values are mapped in-process to the expected `SUPABASE_*` names.
- No keys or token values were printed or persisted.

### Local RLS Test Results

- Command:
  - Captured `npx supabase status -o env` in PowerShell, mapped local values in-process to `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`, stripped surrounding quotes, then ran:
  - `python -m pytest -q backend\tests\test_supabase_rls_integration.py -rs`
- Result:
  - `3 passed in 1.69s`
- Notes:
  - The CLI reported stopped optional services: `supabase_imgproxy_ExpenseTracker` and `supabase_pooler_ExpenseTracker`.
  - Those stopped services did not block Auth, PostgREST, or database RLS verification.

### Schema Validation

- Command:
  - `python -m pytest -q backend\tests\test_supabase_foundation.py`
- Result:
  - `12 passed in 0.03s`
- No database reset, hosted migration, or destructive hosted operation was run.

### Actual Secure Route Two-Account Verification

- Ran an in-process verifier using `fastapi.testclient.TestClient(app)` and the already-running local Supabase stack.
- The verifier:
  - Created two synthetic local Supabase users.
  - Used their real local access tokens.
  - Created distinguishable synthetic transactions through `POST /api/secure/transactions`.
  - Inserted distinguishable synthetic budgets through the ordinary authenticated PostgREST context.
  - Verified `GET /api/secure/data` returned only each user's own transactions and own budget values.
  - Verified a forged `user_id` submitted by User A did not assign ownership to User B.
  - Verified User A could not modify or delete User B's transaction through the secure FastAPI route, and User B could not modify or delete User A's transaction.
  - Verified `GET /api/secure/export` and `GET /api/secure/backup` did not mix user records.
  - Verified missing and invalid bearer tokens were rejected.
  - Verified the legacy SQLite route remained blocked/rejected when accessed with a bearer token and PIN header.
  - Cleaned up synthetic budgets, transactions, categories, and auth users through the local service-role context.
- Result:
  - `actual_secure_routes_two_user_verification: passed`
  - Checks covered: `create/read/update/delete/export/backup/missing-token/invalid-token/legacy-containment`

### Configuration Or Tooling Changes

- No application behavior changes were made.
- No Supabase config changes were made.
- No local database reset was run.
- No hosted Supabase command was run.
- No credentials were written to source files, tests, logs, or documentation.

### Remaining Verification

- Browser two-account verification remains outstanding.
- T-003 is still not marked complete by this environment-recovery task.

## 2026-10-11 - T-003 Browser Two-Account Verification Attempt

### Objective

- Perform the final browser verification against the local Supabase environment using two synthetic accounts and synthetic financial data.
- Preserve all uncommitted implementation work and keep T-003.5 legacy containment active.

### Local App Startup

- Confirmed ports before startup:
  - Backend port `8000`: initially appeared free, then a transient bind conflict occurred.
  - Frontend port `5175`: free.
- Started Vite with local Supabase public values mapped in-process from `npx supabase status -o env`:
  - `VITE_SUPABASE_URL`
  - `VITE_SUPABASE_ANON_KEY`
  - `VITE_API_BASE_URL=http://127.0.0.1:8000`
- Started FastAPI on `http://127.0.0.1:8000`.
- Confirmed `GET /api/auth/me` returned `401` without authentication once the backend was available.
- No hosted Supabase project was used.

### Browser Sequence Performed

- Opened the local app at `http://127.0.0.1:5175`.
- Created synthetic browser User A through the app sign-up UI.
- Verified User A account board displayed User A's synthetic email and `Backend Identity: Verified`.
- Added synthetic transaction `BROWSER_USER_A_ONLY` through the dashboard UI.
- Verified User A saw only User A's transaction and User A's financial summary values.
- Refreshed the page.
- Verified User A identity and User A transaction were restored after refresh.
- Logged out.
- Verified User A's email and transaction were no longer visible on the sign-in screen.
- Created synthetic browser User B through the app sign-up UI.
- Verified User B account board displayed User B's synthetic email and `Backend Identity: Verified`.
- Added synthetic transaction `BROWSER_USER_B_ONLY` through the dashboard UI.
- Verified User B saw only User B's transaction and User B's financial summary values.
- Verified User A email/transaction were not visible while signed in as User B.
- Logged out as User B and signed back in as User A.
- Verified User A saw `BROWSER_USER_A_ONLY`, did not see User B's email, and did not see `BROWSER_USER_B_ONLY`.
- Browser console error check:
  - Result: `0` console errors captured.

### Direct Cross-Account Browser Request

- Attempted to perform the direct cross-account request from the browser automation context while authenticated as User B.
- The Codex in-app browser Playwright evaluate sandbox did not expose `fetch`, `XMLHttpRequest`, `localStorage`, or `sessionStorage`.
- Because custom Authorization-header requests could not be issued from this browser context, the direct browser request step was not completed in-browser.
- This limitation does not invalidate the earlier local FastAPI/PostgREST route verification, but it means the requested browser sequence was not fully completed.

### Synthetic Data Cleanup

- Cleaned up synthetic browser-test local Supabase users through the local service-role admin API.
- Cleanup command printed only the count, not credentials:
  - `synthetic_browser_users_deleted=3`
- Auth user deletion cascaded the synthetic local financial rows through the schema's `on delete cascade` relationships.
- No real financial data was used.

### Result

- Visible browser verification for account board, refresh restoration, logout clearing, account switching, and visible financial isolation passed.
- Direct browser custom-header unauthorized request verification was blocked by the browser automation sandbox.
- T-003 remains incomplete until the direct browser request step is completed in a browser automation context that supports custom-header requests, or manually verified with browser devtools without exposing tokens.

## 2026-10-11 - T-003 Direct Authorization Verification And Closure Review

### Objective

- Complete the remaining direct unauthorized-request verification using a safe local method outside the restricted browser evaluate sandbox.
- Run final regression checks.
- Make an evidence-based T-003 closure decision.

### Defect Found And Fixed

- Found that cross-user `PATCH` and `DELETE` requests against `/api/secure/transactions/{txn_id}` were protected by RLS as no-ops, but the FastAPI route still returned success because PostgREST returned an empty affected set.
- Fixed `backend/postgres/financial.py` to request `return=representation` with `select=id` for update/delete operations and convert empty affected sets to `404 Transaction not found`.
- This keeps RLS as the isolation authority while avoiding false-success responses for hidden or nonexistent records.

### Tests Added Or Updated

- Updated `backend/tests/test_secure_financial_api.py`:
  - Delete now expects a returned affected row for success.
  - Added regression coverage for RLS-hidden update/delete returning `404`.
- Added `backend/tests/test_secure_financial_local_integration.py`:
  - Creates two synthetic local Supabase users.
  - Uses real local Supabase access tokens against the actual FastAPI secure routes.
  - Verifies User B cannot read, update, or delete User A's transaction.
  - Verifies User A's original record remains unchanged.
  - Verifies User B can still access User B's own record.
  - Verifies forged `user_id` values cannot assign ownership to another user.
  - Verifies missing/invalid tokens are rejected.
  - Verifies the legacy SQLite route remains blocked with a valid PIN.
  - Cleans up only synthetic local users and rows created for the test.

### Direct Authorization Evidence

- Command:
  - Local Supabase env was mapped in-process from `npx supabase status -o env`, without printing values.
  - `python -m pytest -q backend\tests\test_secure_financial_local_integration.py -rs`
- Result:
  - `1 passed in 1.57s`
- Combined local RLS/direct route command:
  - `python -m pytest -q backend\tests\test_supabase_rls_integration.py backend\tests\test_secure_financial_local_integration.py -rs`
- Result:
  - `4 passed in 2.74s`
- Notes:
  - The Supabase CLI reported stopped optional services: `supabase_imgproxy_ExpenseTracker` and `supabase_pooler_ExpenseTracker`.
  - Auth, PostgREST, database, and RLS verification succeeded without those optional services.

### Final Regression Results

- `pytest -q`
  - Result: passed.
  - Output summary: `38 passed, 4 skipped in 3.72s`.
  - Skips: local Supabase integration tests skip in the default suite unless local Supabase variables are mapped into the process.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 8 passed (8)`, `Tests 46 passed (46)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `847 modules transformed`, built in `954ms`.
  - Warning: Vite chunk-size warning remains; main app chunk is `1,211.07 kB` minified.
- `python -m compileall backend`
  - Result: passed.
- `python -m pytest -q backend\tests\test_supabase_foundation.py`
  - Result: passed.
  - Output summary: `12 passed in 0.04s`.
- `git diff --check`
  - Result: passed.
  - Warnings: Git reported LF-to-CRLF conversion warnings for existing modified files.

### Closure Review

- Auth lifecycle invokes backend identity verification after session restoration and auth-state changes.
- The account board displays the current authenticated account and backend verification state.
- Secure financial routes use verified JWT identity and ordinary local Supabase/PostgREST authenticated access.
- RLS and backend route behavior enforce per-user ownership for transactions, categories, budgets, summaries, export, and backup.
- Dashboard and browser-visible account switching did not leak stale financial state in the local browser verification.
- Missing and invalid tokens are rejected.
- Forged `user_id` values do not change ownership.
- T-003.5 legacy SQLite financial API routes remain blocked.
- Existing SQLite records were preserved; no ownership was guessed or imported.
- No hosted Supabase project or real financial data was used.

### T-003 Status

- T-003 is COMPLETE based on:
  - Passing mocked/unit regression tests.
  - Passing local Supabase RLS integration tests.
  - Passing direct local FastAPI/PostgREST two-user authorization verification.
  - Passing visible browser two-account verification.
  - Passing final frontend/backend/build/type/lint/diff gates.

## 2026-10-11 - T-005 Account UX, Password Recovery, Budgets, And Telegram UI Cleanup

### Objective

- Improve post-T-003 account UX without weakening JWT verification, RLS, or T-003.5 containment.
- Add password-strength feedback, password recovery, authenticated password update, and user-owned budget management.
- Remove active Telegram connection/options from the V1 UI while leaving backend bot implementation untouched for a future V3 review.

### Implementation

- Added shared frontend password feedback in `frontend/src/utils/password.ts`.
  - Validation is aligned with current local Supabase configuration: `minimum_password_length = 6`; stronger feedback is advisory, not presented as a hard Supabase rule.
- Updated `AuthPanel` sign-in/sign-up UX:
  - Password strength feedback while typing.
  - Password visibility toggle.
  - Confirm-password validation for sign-up.
  - Neutral forgot-password request copy that does not reveal whether an arbitrary email has an account.
- Added Supabase password recovery support:
  - `AuthProvider.resetPassword(email)` calls Supabase Auth password reset with a recovery redirect.
  - Added `PasswordRecoveryPage` at `/auth/recovery` for recovery-session password updates.
  - Added `VITE_SUPABASE_RECOVERY_REDIRECT_URL` to `.env.example`.
  - Added `http://localhost:5175/auth/recovery` to local Supabase `additional_redirect_urls`.
  - Hosted Supabase deployments must allow-list the same hosted recovery URL in the Supabase Auth redirect settings.
- Added authenticated change-password support:
  - `AuthProvider.updatePassword(password)` calls Supabase Auth `updateUser`.
  - `AccountBoard` provides the authenticated change-password form.
  - Plaintext passwords are not stored or logged.
- Removed visible `Backend Identity: Verified` text from the active account UI.
  - Backend identity verification remains active; user-facing errors now describe account access verification without exposing internal implementation labels.
- Added user-owned budget CRUD through secure FastAPI/PostgREST routes:
  - `GET /api/secure/budgets`
  - `POST /api/secure/budgets`
  - `PATCH /api/secure/budgets/{budget_id}`
  - `DELETE /api/secure/budgets/{budget_id}`
  - Budget ownership is derived from the verified bearer token and sent to Supabase/PostgREST with the user's access token and the public anon key so RLS remains in force.
  - Dashboard data now includes `config.budgetItems` with spending and remaining values derived from the current user's transactions.
  - No SQLite fallback was added.
- Added `BudgetManager` to the dashboard:
  - Create, view, edit, and delete budgets.
  - Required field, amount, period, and custom end-date validation.
  - INR formatting and empty state.
  - Spending/remaining display from current user transaction data.
- Removed Telegram UI entry points from active V1:
  - `ActivitySidebar` no longer renders `BotStatus`.
  - `DataOperations` no longer states that Telegram capture is active.
  - `backend/bot.py` and bot configuration were not deleted or changed.
  - Telegram remains deferred for a future V3 integration; no claim is made that Telegram entries write to the new PostgreSQL financial store.
- Legacy SQLite financial API containment remains in place. Existing SQLite data was not deleted, reset, migrated, or assigned to any Supabase account.

### Tests Added Or Updated

- Frontend:
  - `AuthPanel` tests for password feedback, confirm-password mismatch, forgot-password flow, and recovery redirect.
  - `AuthProvider` tests for Supabase password recovery/update methods and no token/password logging through those flows.
  - `PasswordRecoveryPage` tests for missing recovery sessions, successful password update, weak password, and mismatch handling.
  - `AccountBoard` tests for current email display, absence of the technical backend identity string, generic verification errors, logout, and password change.
  - `BudgetManager` tests for empty state, create, edit, delete, validation, and displayed remaining budget.
  - API helper tests for secure budget create/update/delete bearer headers.
  - Data operations regression test for current-account PDF labels and no visible Telegram text.
- Backend:
  - Secure financial API tests for budget create/update/delete requests, owner derivation from verified identity, and RLS-hidden budget update denial.
  - Local secure-route integration test now verifies two-user budget isolation, forged `user_id` rejection by ownership derivation, and cross-user budget update/delete denial.

### Validation Results

- `npm test -- --runInBand`
  - Result: failed before tests ran.
  - Reason: Vitest does not support the Jest `--runInBand` option in this project.
- `npm test`
  - Result: passed.
  - Output summary: `Test Files 10 passed (10)`, `Tests 56 passed (56)`.
- `pytest`
  - Initial default run result: `40 passed, 4 skipped in 1.30s`.
  - Skip reason: local Supabase service-role-backed integration variables were not present in the default shell environment.
- Full backend run with local Supabase env derived in-process from `npx supabase status -o env`, without printing values:
  - Result: passed.
  - Output summary: `44 passed in 4.74s`.
- Local Supabase RLS and secure-route integration subset with in-process local env:
  - Result: passed.
  - Output summary: `4 passed in 3.33s`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Warning: Vite chunk-size warning remains; largest built chunk reported as `1,227.21 kB` minified.
- `python -m compileall backend`
  - Result: passed.
- TOML syntax validation:
  - Command: `python -c "import pathlib, tomllib; tomllib.loads(pathlib.Path('supabase/config.toml').read_text(encoding='utf-8')); print('supabase/config.toml OK')"`
  - Result: passed.
- Supabase schema lint:
  - Command: `npx supabase db lint --local`
  - Result: passed; `No schema errors found`.
- `git diff --check`
  - Result: passed.
  - Warning: Git reported LF-to-CRLF conversion warnings for modified files.

### Manual Browser Verification

- Not performed for T-005 in this pass.
- Remaining manual checks:
  - Weak-password feedback during sign-up.
  - Password recovery email request and recovery session.
  - Password update and subsequent login.
  - Account board email display without the technical verification string.
  - Create/edit/delete budgets as one local synthetic user.
  - Confirm another local synthetic user cannot read or modify that user's budgets.
  - Empty budget state for a new user.
  - Confirm Telegram connection controls no longer appear in the active UI.
  - Confirm manual income and expense entry still works.
  - Confirm existing transaction isolation remains intact.

### Known Limitations

- Password recovery requires the hosted Supabase Auth redirect allow-list to include the deployed `/auth/recovery` URL before hosted recovery emails are used.
- Current password strength feedback is intentionally conservative and aligned to the configured Supabase minimum length; it is not a cryptographic password-quality guarantee.
- Budget spending is calculated from currently returned user-owned transactions for matching expense categories; date-window-specific budget spending can be refined later if product requirements demand it.
- Telegram is intentionally hidden from the active V1 UI and remains deferred to V3; existing backend bot code was not audited or migrated to PostgreSQL in this ticket.

## 2026-10-11 - Trakoria V2 Design-Driven Implementation And Password Recovery Follow-Up

### Objective

- Use `C:\Users\Admin\Downloads\Trakoria Dashboard Redesign (1).html` as the primary visual reference for the authenticated dashboard.
- Align the active React app with the approved V2 Overview, Add Transaction popup, Budgets, Transactions desktop/phone, and Settings patterns where practical within the current architecture.
- Keep T-003 secure `/api/secure/*` financial access, per-user PostgreSQL/RLS isolation, and T-003.5 legacy SQLite containment intact.
- Tighten password recovery/change-password UX to the configured local Supabase password policy.

### Design Reference Inspection

- The supplied HTML reference was accessible and inspected locally.
- The reference contains approved variants for:
  - first-run/auth,
  - dashboard/overview,
  - budget view,
  - desktop transaction ledger states,
  - phone overview,
  - phone transactions,
  - add-transaction dialog,
  - settings.
- Approved visual patterns identified:
  - dark terminal-inspired shell,
  - persistent desktop sidebar,
  - mobile bottom navigation with a central add action,
  - compact metric cards,
  - modal add-transaction flow,
  - grouped transaction ledger,
  - calendar/date filter,
  - risk-oriented budget rows,
  - account/settings panels.
- The design reference includes placeholder sample amounts, transaction labels, budget examples, and Telegram copy; these were not hardcoded into production behavior.

### Comparison Findings

- Existing secure auth, backend identity verification, PostgreSQL/RLS-backed transaction reads/writes, and budget CRUD were already present from T-003/T-005 work.
- The current dashboard was still a simpler one-page composition and did not match the approved multi-screen V2 shell.
- The app lacked the approved V2 navigation set: Overview, Transactions, Budgets, Insights, Data, Settings.
- Add transaction existed, but not as the approved modal-only entry flow from the desktop top bar and mobile center add button.
- Transactions lacked the approved combined search/filter/chip/calendar/grouped-ledger interaction model.
- Settings existed only partially through account/password components, not as a dedicated V2 screen.
- Active Telegram UI had already been mostly removed, but this pass rechecked the active V2 surfaces for Telegram/bot copy.

### Implementation

- Reworked `frontend/src/pages/DashboardPage.tsx` into a V2 authenticated shell:
  - desktop sidebar and mobile bottom navigation,
  - Overview, Transactions, Budgets, Insights, Data, and Settings screens,
  - approved Add Transaction modal entry points,
  - real authenticated transaction and budget data only,
  - meaningful empty/loading/error states,
  - no production hardcoded sample financial data.
- Added transaction update support through the existing secure frontend/backend path:
  - `frontend/src/services/api.ts`,
  - `frontend/src/hooks/useTransactions.ts`,
  - `frontend/src/types/transaction.ts`,
  - `frontend/src/App.tsx`.
- Transactions screen now supports:
  - live search,
  - numeric `above` / `below` search expressions,
  - type/category/date filters,
  - active filter chips and Clear all,
  - day calendar with upcoming dates disabled,
  - accessible calendar-day total labels,
  - grouped-by-day ledger rows with daily totals,
  - prefilled edit dialog,
  - delete confirmation,
  - real retry callback through `useTransactions.refresh`.
- Budgets screen uses the existing user-owned `BudgetManager` with secure budget endpoints.
- Settings screen now includes:
  - read-only signed-in email,
  - change-password form with show/hide, confirmation, requirement feedback, and disabled submit until valid,
  - terminal-lock section that does not pretend the legacy PIN is active in V2,
  - currency/grouping/decimal preview and non-conversion warning,
  - logout action.
- Password policy alignment:
  - `frontend/src/utils/password.ts` now requires at least 8 characters and at least one number.
  - `supabase/config.toml` now uses `minimum_password_length = 8` and `password_requirements = "letters_digits"`.
  - Sign-up, recovery, account-board, and settings password flows were updated to match that policy.
- Password recovery remains implemented through Supabase Auth:
  - recovery request uses `resetPasswordForEmail(...)` with `VITE_SUPABASE_RECOVERY_REDIRECT_URL`.
  - `/auth/recovery` accepts a restored Supabase recovery session and calls `updateUser({ password })`.
  - UI uses privacy-safe recovery request confirmation.
- Telegram/bot UI:
  - active V2 dashboard surfaces do not expose Telegram connection controls, bot-online status, `/add` hints, or visible "via bot" labels.
  - backend bot code remains in place for future V3 scope.
- Visible `Backend Identity: Verified` text remains removed from user-facing account UI while backend identity verification remains active.

### Tests Added Or Updated

- Added `frontend/src/__tests__/pages/DashboardPage.test.tsx` for V2 navigation, Telegram UI absence, add-transaction modal save, transaction numeric filtering/editing, settings password validation, and logout.
- Updated existing auth/account/recovery tests for the 8-character plus number password policy and disabled invalid-submit behavior.
- Updated API helper tests for secure transaction update requests.

### Automated Validation Results

- `npm test`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 60 passed (60)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `75 modules transformed`; output included `dist/index.html`, CSS, and JS bundle; no Vite chunk-size warning in this run.
- `pytest -q`
  - Result: passed with skips.
  - Output summary: `40 passed, 4 skipped in 1.89s`.
- `pytest -q -rs`
  - Result: passed with skips.
  - Output summary: `40 passed, 4 skipped in 2.15s`.
  - Skips: local Supabase RLS integration tests require `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in the process environment.
- Local Supabase RLS/secure-route subset with local CLI values mapped in-process without printing values:
  - Command: `python -m pytest -q backend\tests\test_supabase_rls_integration.py backend\tests\test_secure_financial_local_integration.py -rs`
  - Result: passed.
  - Output summary: `4 passed in 4.13s`.
- Full backend suite with local CLI values mapped in-process without printing values:
  - Command: `python -m pytest -q -rs`
  - Result: passed.
  - Output summary: `44 passed in 5.69s`.
- `python -m compileall backend`
  - Result: passed.
- TOML syntax validation:
  - Command: `python -c "import pathlib, tomllib; tomllib.loads(pathlib.Path('supabase/config.toml').read_text(encoding='utf-8')); print('supabase/config.toml OK')"`
  - Result: passed; `supabase/config.toml OK`.
- Supabase schema lint:
  - Initial sandboxed run failed because the Supabase CLI attempted to write telemetry/cache data under `C:\Users\Admin\.supabase`.
  - Escalated rerun command: `npx supabase db lint --local`
  - Result: passed; `No schema errors found`.
- `git diff --check`
  - Result: passed before this log entry.
  - Warning: Git reported LF-to-CRLF conversion warnings for modified files.

### Manual And Browser Verification

- Browser verification was not performed in this pass.
- Local Mailpit or hosted recovery email delivery was not verified in this pass.
- No hosted Supabase project, hosted SMTP provider, real financial data, real passwords, or real recovery tokens were used.

### Required Supabase Password Recovery Configuration

- Local development:
  - `supabase/config.toml` allow-lists `http://localhost:5175/auth/recovery`.
  - `VITE_SUPABASE_RECOVERY_REDIRECT_URL` should point to `http://localhost:5175/auth/recovery`.
  - Local email delivery should be verified through local Supabase Mailpit when performing browser/manual recovery checks.
- Hosted deployment:
  - Add the deployed `https://<production-domain>/auth/recovery` URL to Supabase Auth redirect allow-list.
  - Configure Supabase Auth SMTP with a verified sender domain and provider credentials in the Supabase dashboard or hosting secret store.
  - Do not commit SMTP credentials or place them in frontend code.
  - Do not treat a successful reset API response as proof that email delivery works; verify an actual recovery email link end-to-end before release.

### Known Limitations And Remaining Verification

- This V2 pass is not marked complete because browser verification and actual email-delivery/recovery-link verification were not performed.
- The active V2 dashboard is substantially closer to the approved reference, but `DashboardPage.tsx` is now large and should be split into focused components in a follow-up cleanup pass.
- Currency/format settings currently affect the displayed V2 session preview/rendering but are not yet persisted as user preferences.
- Data screen exports the currently loaded authenticated account data from the frontend state; hosted export/download behavior should be browser-verified before release.
- Password reset email delivery still requires local Mailpit or hosted SMTP verification.
- Existing SQLite data was preserved and no ownership was guessed or migrated.

## 2026-10-11 - V2 Critical Fixes: Mobile Filter Dropdown And Password Recovery

### Objective

- Fix the Transactions filter dropdown presentation defect without changing working financial logic.
- Verify and harden password recovery request/session/update behavior.
- Preserve Supabase Auth, secure `/api/secure/*` routes, JWT verification, PostgreSQL RLS, and T-003.5 legacy SQLite containment.

### Issue A - Mobile Filter Dropdown

#### Investigation

- Inspected `frontend/src/pages/DashboardPage.tsx`.
- Confirmed the Transactions filter controls for type, category, and date range were native HTML `<select>` elements.
- The closed controls were styled dark, but native select option popups are rendered by the browser/OS and cannot be reliably styled with app CSS, especially on mobile browsers.
- This explains the observed giant white popup over the dark V2 dashboard.

#### Implementation

- Replaced the three Transactions filter `<select>` controls with an accessible custom dark `FilterDropdown` listbox component in `frontend/src/pages/DashboardPage.tsx`.
- The new dropdowns preserve existing filter state and filtering behavior.
- Added:
  - dark V2 styling for closed and open states,
  - selected-value display,
  - `aria-haspopup="listbox"`, `aria-expanded`, `role="listbox"`, and `role="option"`,
  - focus on the selected option when opened,
  - Escape-to-close behavior,
  - outside-click dismissal,
  - bounded dropdown height with scrolling.
- Backend APIs and financial logic were not changed for this issue.

#### Tests

- Updated `frontend/src/__tests__/pages/DashboardPage.test.tsx`.
- Added coverage for:
  - opening the type dropdown,
  - selecting a type,
  - opening/selecting category,
  - opening date range,
  - Escape-to-close,
  - preserving selected values and existing filtering behavior.

#### Browser Check

- Used the in-app browser against `http://localhost:5175`.
- Created and then deleted a synthetic local Supabase user for the check.
- Verified the Transactions type filter rendered as an in-app dark listbox, not a native white popup.
- Observed viewport reported by the browser page: `1280x720`.
- Attempted to open a mobile-sized browser tab with a `390x844` viewport option, but the in-app browser still reported/rendered at `1280x720`; true narrow viewport emulation was not available through this tool in this pass.
- No real-device verification was performed.

### Issue B - Password Recovery

#### Investigation

- Inspected:
  - `frontend/src/pages/PasswordRecoveryPage.tsx`,
  - `frontend/src/App.tsx`,
  - `frontend/src/auth/AuthProvider.tsx`,
  - `frontend/src/auth/auth-context.ts`,
  - `frontend/src/services/supabase.ts`,
  - `supabase/config.toml`,
  - `.env.example`,
  - password recovery tests,
  - this development log.
- Confirmed the app already calls `supabase.auth.resetPasswordForEmail(email, { redirectTo })`.
- Confirmed the local redirect URL is configured as `http://localhost:5175/auth/recovery` in `.env.example` and `supabase/config.toml`.
- Confirmed `createSupabaseBrowserClient()` has `detectSessionInUrl: true`.
- Found a recovery-page state gap: `/auth/recovery` accepted any existing Supabase session as eligible to show the new-password form, rather than requiring a Supabase recovery context.
- Email non-delivery cannot be fixed from frontend code alone when SMTP/provider/domain configuration is missing or blocked. A successful Supabase API response only means the request was accepted by Supabase Auth, not that an email reached an inbox.

#### Implementation

- Added `isPasswordRecovery` to the auth context.
- `AuthProvider` now sets recovery mode when:
  - Supabase emits the `PASSWORD_RECOVERY` auth event, or
  - the URL contains a recovery marker from the reset link.
- Sign-up, sign-in, and sign-out clear recovery mode.
- `PasswordRecoveryPage` now:
  - shows the password reset form only when both a session and a recovery context are present,
  - treats ordinary sessions on `/auth/recovery` as invalid recovery state,
  - shows a useful expired/missing/already-used link message,
  - validates weak and mismatched passwords before update,
  - reports success only after `updateUser({ password })` succeeds,
  - provides a Return To Sign In action after success or invalid recovery state.

#### Tests

- Updated `frontend/src/__tests__/pages/PasswordRecoveryPage.test.tsx`.
- Updated `frontend/src/__tests__/components/AuthPanel.test.tsx`.
- Added/covered:
  - reset request success and redirect URL,
  - reset request API error handling,
  - missing/expired recovery state,
  - ordinary non-recovery session rejected on recovery route,
  - valid recovery session password update,
  - weak password disabled state,
  - mismatch validation,
  - password update failure,
  - successful update with return-to-sign-in action present.

#### Local Email Integration Verification

- Used local Supabase and Mailpit only.
- Created a synthetic local user.
- Requested password recovery via Supabase Auth.
- Confirmed an actual recovery email was captured in local Mailpit.
- Opened the captured Supabase auth link programmatically without printing the URL or tokens.
- Confirmed the link redirected to `/auth/recovery` with a recovery session marker.
- Used the recovery session to update the password.
- Confirmed sign-in with the new password succeeded.
- Deleted the synthetic local user after verification.
- No tokens, recovery links, passwords, SMTP credentials, service-role keys, or `.env` values were printed.

### Required Manual Hosted Configuration

- Hosted Supabase Auth must allow-list the deployed recovery URL:
  - `https://<production-domain>/auth/recovery`
- Local development should keep:
  - `http://localhost:5175/auth/recovery`
- Configure custom SMTP in Supabase Auth with:
  - a production email provider,
  - a verified sender domain,
  - provider credentials stored only in Supabase/hosting secret settings,
  - no SMTP credentials in Git or frontend code.
- Hosted delivery remains unverified until a real hosted recovery email is received and used successfully with a synthetic hosted test account.

### Validation Results

- `npm test`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 64 passed (64)`.
- `npm run lint`
  - Result: passed.
- `npx tsc --noEmit`
  - Result: passed.
- `npm run build`
  - Result: passed.
  - Output summary: `75 modules transformed`; built `dist/index.html`, CSS, and JS bundle.
- `pytest -q -rs`
  - Result: passed with local-Supabase integration skips in the default shell.
  - Output summary: `40 passed, 4 skipped in 0.86s`.
  - Skip reason: default shell did not provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- Local Supabase RLS/secure financial subset with local CLI values mapped in-process:
  - Command: `python -m pytest -q backend\tests\test_supabase_rls_integration.py backend\tests\test_secure_financial_local_integration.py -rs`
  - Result: passed.
  - Output summary: `4 passed in 2.91s`.
- Full backend suite with local CLI values mapped in-process:
  - Command: `python -m pytest -q -rs`
  - Result: passed.
  - Output summary: `44 passed in 3.97s`.
- Local Supabase/Mailpit recovery script:
  - Result: passed.
  - Output summary:
    - `local recovery email captured: yes`
    - `local recovery redirect route: /auth/recovery`
    - `local recovery password update: passed`
    - `local sign-in with new password: passed`
- `python -m compileall backend`
  - Result: passed.
- `git diff --check`
  - Result: passed.
  - Warning: Git reported LF-to-CRLF conversion warnings for modified files.

### Status

- Issue A is fixed in code and automated tests. Browser rendering was verified in the available in-app browser viewport, but not in a true narrow/mobile viewport because viewport emulation was unavailable.
- Issue B is fixed for local Supabase/Mailpit and automated flows. Hosted SMTP/email delivery remains pending project-owner configuration and hosted end-to-end verification.

## 2026-10-11 - V2 Final Mobile Budgets Fix

### Objective

- Fix the remaining native mobile dropdown issue in the Budgets form only.
- Preserve existing budget create, edit, delete, validation, and period calculation behavior.
- Do not modify password recovery, backend authorization, financial APIs, or unrelated screens.

### Investigation

- Inspected `frontend/src/components/BudgetManager.tsx`.
- Found two native `<select>` controls in the Budgets form:
  - `Category`
  - `Period`
- The Period select was the reported mobile white-popup issue, and Category had the same native-popup risk.
- Start and end dates were already stored as date-only input values, but edit mode accepted API values directly. If an API ever returned an ISO timestamp, the browser date input could receive an invalid value or show an inconsistent calendar date.

### Implementation

- Extracted the existing Transactions dark listbox into `frontend/src/components/ui/FilterDropdown.tsx`.
- Updated `frontend/src/pages/DashboardPage.tsx` to import the shared dropdown instead of defining it inline.
- Replaced Budgets form native dropdowns with the shared dark listbox:
  - `Budget category`
  - `Budget period`
- Budget period options remain:
  - Weekly
  - Monthly
  - Yearly
  - Custom
- Added date-only normalization in `BudgetManager`:
  - form state and edit-mode population use `YYYY-MM-DD`,
  - validation compares date-only strings,
  - save payload sends date-only `start_date` and `end_date`,
  - budget cards display date-only start/end dates.
- Kept native date inputs as `type="date"` because they are date pickers, not dropdown selects; no UTC `Date` construction was introduced.
- Adjusted the Budgets form grid so controls stack cleanly on narrow screens and do not require horizontal overflow.

### Tests

- Updated `frontend/src/__tests__/components/BudgetManager.test.tsx`.
- Added/covered:
  - dark category listbox opens and selects a category,
  - all period options can be selected: Weekly, Monthly, Yearly, Custom,
  - custom-period end date is required and must not precede start date,
  - start date payload preserves the selected date,
  - edit mode normalizes ISO-like stored dates to date-only input values,
  - edited start/end dates are submitted as date-only values.

### Validation Results

- Focused frontend tests:
  - Command: `npm test -- BudgetManager DashboardPage`
  - Result: passed.
  - Output summary: `Test Files 2 passed (2)`, `Tests 9 passed (9)`.
- Full frontend tests:
  - Command: `npm test`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 66 passed (66)`.
- TypeScript:
  - Command: `npx tsc --noEmit`
  - Result: passed.
- Lint:
  - Command: `npm run lint`
  - Result: passed.
- Production build:
  - Command: `npm run build`
  - Result: passed.
  - Output summary: `76 modules transformed`; built `dist/index.html`, CSS, and JS bundle.
- `git diff --check`
  - Result: passed.
  - Warning: Git reported LF-to-CRLF conversion warnings for modified files.

### Browser Verification

- Real `393 x 852` browser viewport verification was attempted but not available in this environment:
  - the in-app browser previously rendered/reported desktop dimensions even when a mobile viewport was requested,
  - Chrome browser automation was unavailable,
  - Playwright was not installed in the project.
- Therefore, no real iPhone 16 / `393 x 852` verification is claimed in this pass.

### Status

- Budgets native dropdown issue is fixed in code and automated tests.
- Manual Chrome DevTools verification at `393 x 852` remains recommended before release.

## 2026-10-11 - T-006 Deployment Readiness Audit

### Objective

- Audit Trakoria V2 for staging deployment readiness on Cloudflare Pages and Render.
- Preserve local development on `localhost:5175`.
- Avoid deployment, hosted data changes, commits, or secret disclosure.

### Findings

- `backend/api.py` exports `app = FastAPI()`, so Render can start the ASGI app with Uvicorn.
- Secure financial routes remain under `/api/secure/*` and depend on verified bearer JWT identity.
- Supabase JWT verification is environment-driven through `SUPABASE_URL` and `SUPABASE_JWT_AUDIENCE`; issuer and JWKS URLs are derived from the configured Supabase project URL.
- Secure PostgREST financial access uses the Supabase anon key plus the verified user's access token so RLS evaluates requests in the ordinary authenticated context.
- Frontend code uses public `VITE_` variables only. No frontend service-role key usage was found.
- Legacy SQLite/PIN routes remain present but contained by the T-003.5 blocker for `/api/data`, `/api/transactions`, `/api/export`, and `/api/backup`.
- The Telegram bot implementation remains outside the FastAPI app. It should not be run as part of the Render staging web service until the V3 integration is reviewed.
- Pre-audit deployment blockers found:
  - wildcard backend CORS,
  - no backend requirements file for a clean Render install,
  - no Cloudflare Pages SPA rewrite for `/auth/callback` and `/auth/recovery`,
  - hosted frontend could fall back to an invalid same-host `:8000` API URL if `VITE_API_BASE_URL` was missing.

### Implementation

- Added explicit CORS origin handling in `backend/config.py`.
  - `CORS_ORIGINS` is comma-separated.
  - Wildcard `*` is rejected.
  - Local defaults remain `http://localhost:5175` and `http://127.0.0.1:5175`.
- Updated `backend/api.py` to use the CORS allowlist and added `GET /healthz`.
- Added `backend/requirements.txt` for Render installation.
- Added `frontend/public/_redirects` with `/* /index.html 200` for Cloudflare Pages SPA deep links.
- Updated `frontend/src/services/api.ts` so hosted frontends require an explicit `VITE_API_BASE_URL`; localhost still falls back to port `8000`.
- Updated `.env.example` with deployment-relevant public/local placeholders and CORS configuration.
- Added backend tests for CORS configuration and health checks.
- Added frontend API helper tests for hosted API URL behavior.

### Deployment Instructions

- Cloudflare Pages:
  - Project root: `frontend`.
  - Build command: `npm run build`.
  - Build output directory: `dist`.
  - Required environment variable names:
    - `VITE_SUPABASE_URL`
    - `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY`
    - `VITE_API_BASE_URL`
    - `VITE_SUPABASE_REDIRECT_URL`
    - `VITE_SUPABASE_RECOVERY_REDIRECT_URL`
- Render web service:
  - Build command: `pip install -r backend/requirements.txt`.
  - Start command: `uvicorn backend.api:app --host 0.0.0.0 --port $PORT`.
  - Required environment variable names:
    - `SUPABASE_URL`
    - `SUPABASE_ANON_KEY`
    - `SUPABASE_JWT_AUDIENCE`
    - `CORS_ORIGINS`
    - `APP_PIN`
  - Do not configure frontend-exposed service-role values.
  - `SUPABASE_SERVICE_ROLE_KEY` is not required for the deployed secure financial request path and should remain server-only if ever used for an explicitly reviewed backend task.
- Supabase Auth:
  - Set hosted Site URL to the Cloudflare Pages staging URL.
  - Add hosted redirect URLs for `/auth/callback` and `/auth/recovery`.
  - Preserve local redirect URLs for `http://localhost:5175/auth/callback` and `http://localhost:5175/auth/recovery`.
  - Configure SMTP and sender-domain verification before claiming hosted password recovery delivery.
- Database/RLS:
  - Apply existing migrations only to the intended hosted staging project.
  - Verify RLS is enabled for `categories`, `transactions`, and `budgets`.
  - Confirm Supabase backups and staging retention settings in the Supabase dashboard.
  - Do not import or assign ownership for legacy SQLite records as part of deployment setup.

### Validation Results

- Focused frontend API tests:
  - Command: `npm test -- api`
  - Result: passed.
  - Output summary: `Test Files 1 passed (1)`, `Tests 13 passed (13)`.
- Focused backend deployment/JWT tests:
  - Command: `pytest -q backend\tests\test_deployment_config.py backend\tests\test_auth_jwt.py -rs`
  - Result: passed.
  - Output summary: `16 passed in 0.71s`.
- Full frontend tests:
  - Command: `npm test`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 67 passed (67)`.
- Full backend tests:
  - Command: `pytest -q -rs`
  - Result: passed with local-Supabase integration skips in the default shell.
  - Output summary: `44 passed, 4 skipped in 3.30s`.
  - Skip reason: default shell did not provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
- Local Supabase RLS/secure financial subset with local CLI values mapped in-process:
  - Command: `python -m pytest -q backend\tests\test_supabase_rls_integration.py backend\tests\test_secure_financial_local_integration.py -rs`
  - Result: passed.
  - Output summary: `4 passed in 2.92s`.
- Lint:
  - Command: `npm run lint`
  - Result: passed.
- TypeScript:
  - Command: `npx tsc --noEmit`
  - Result: passed.
- Production build:
  - Command: `npm run build`
  - Result: passed.
  - Output summary: `76 modules transformed`; built `dist/index.html`, CSS, and JS bundle.
  - Confirmed `frontend/dist/_redirects` exists after build.
- Python compile check:
  - Command: `python -m compileall backend`
  - Result: passed.
- Supabase schema lint:
  - Command: `npx supabase db lint --local`
  - Result: passed.
  - Output summary: `No schema errors found`.
- Whitespace diff check:
  - Command: `git diff --check`
  - Result: passed.
  - Warning: Git reported LF-to-CRLF conversion warnings for modified files.

### Readiness

- Cloudflare Pages: NEEDS MANUAL ACTION.
  - Code/config is ready for SPA routing, but the project must be created/configured with the required public environment variables.
- Render: NEEDS MANUAL ACTION.
  - Code/config is ready for a Python web service, but the service must be created/configured with explicit CORS and Supabase environment variables.
- Supabase Auth: NEEDS MANUAL ACTION.
  - Hosted redirect URLs, Site URL, and SMTP/sender-domain settings must be configured and tested in the hosted project.
- Database/RLS: NEEDS MANUAL ACTION.
  - Local RLS tests passed. Hosted staging migrations, RLS status, and backups must be verified without touching production data.

### Limitations

- No Cloudflare, Render, or hosted Supabase deployment was performed.
- No hosted browser verification was performed.
- No production or hosted financial data was read or modified.

## 2026-10-11 - T-007 Staging Deployment Prep Audit

### Repository State

- Branch: `main`, tracking `origin/main`.
- Initial working tree: clean; no tracked modifications and no untracked files.
- Ignored local files preserved and not staged: `.env`, `frontend/.env.local`, `expenses.db`, caches, local Supabase temp state, `frontend/dist/`, and dependency folders.
- Tracked-file audit found no tracked `.env`, local database, credential, token, or service-role files beyond placeholder `.env.example`.
- Found root `node_modules/` tracked in Git despite ignore rules. These generated dependencies are being removed from the Git index only; the local files remain on disk and ignored.

### Staging Configuration Review

- Frontend build remains Vite-based for Cloudflare Pages with public `VITE_*` environment variables supplied by the hosting environment.
- Backend staging remains Render-compatible through explicit environment variables, including `CORS_ORIGINS`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_AUDIENCE`.
- Service-role keys, database URLs, JWT secrets, OAuth secrets, and real financial data must remain outside frontend variables and outside Git.
- Hosted Supabase, Cloudflare Pages, and Render configuration still require manual provider-side setup before deployment.

### Validation Results

- Whitespace diff check:
  - Command: `git diff --check`
  - Result: passed.
- Frontend tests:
  - Command: `npm test -- --run`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 67 passed (67)`.
- Frontend lint:
  - Command: `npm run lint`
  - Result: passed.
- Frontend TypeScript:
  - Command: `npx tsc -p tsconfig.json --noEmit`
  - Result: passed.
- Frontend production build:
  - Command: `npm run build`
  - Result: passed.
  - Output summary: `76 modules transformed`; built `dist/index.html`, CSS, and JS bundle.

- Backend tests:
  - Command: `pytest -q backend\tests -rs`
  - Result: passed with local-Supabase integration skips in the default shell.
  - Output summary: `44 passed, 4 skipped in 2.41s`.
  - Skip reason: shell did not provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

### Deployment Commit Scope

- Include `docs/progress/DEVELOPMENT_LOG.md`.
- Include removal of tracked root `node_modules/` files from Git.
- Keep uncommitted/ignored: `.env`, `frontend/.env.local`, `expenses.db`, caches, Supabase temp state, build output, and local dependency folders.

## 2026-10-11 - T-008 Cloudflare Pages Lockfile Repair

### Cause

- Cloudflare Pages runs from `frontend/` with `npm ci`, which requires `frontend/package.json` and `frontend/package-lock.json` to match exactly.
- The frontend lockfile was missing generated bundled optional dependency metadata under `@tailwindcss/oxide-wasm32-wasi`, including its bundled `@napi-rs/wasm-runtime` peer metadata for `@emnapi/runtime`.
- `frontend/package.json` did not require an application dependency change; the inconsistency was in the generated lockfile metadata.

### Fix

- Repaired `frontend/package-lock.json` with npm `11.6.2` using `npm install --package-lock-only`.
- No application source files, dependency ranges, root package files, environment files, credentials, or local data files were changed.
- Root `package.json` and `package-lock.json` were checked separately and did not require changes.

### Validation Results

- Frontend isolated install:
  - Command: `npm ci --cache C:\ExpenseTracker\.trakoria\npm-cache` in a temp copy containing only `frontend/package.json` and `frontend/package-lock.json`.
  - Result: passed.
  - Output summary: `added 310 packages, and audited 311 packages in 11s`; `6 vulnerabilities (1 moderate, 5 high)` reported by npm audit.
- Root isolated install:
  - Command: `npm ci --cache C:\ExpenseTracker\.trakoria\npm-cache` in a temp copy containing only root `package.json` and `package-lock.json`.
  - Result: passed.
  - Output summary: `added 32 packages, and audited 33 packages in 7s`; `1 moderate severity vulnerability` reported by npm audit.
- Frontend tests:
  - Command: `npm test -- --run`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 67 passed (67)`.
- Frontend lint:
  - Command: `npm run lint`
  - Result: passed.
- Frontend TypeScript:
  - Command: `npx tsc -p tsconfig.json --noEmit`
  - Result: passed.
- Frontend production build:
  - Command: `npm run build`
  - Result: passed.
  - Output summary: `76 modules transformed`; built `dist/index.html`, CSS, and JS bundle.

- Whitespace diff check:
  - Command: `git diff --check`
  - Result: passed.
  - Warning: Git reported LF-to-CRLF conversion warning for `frontend/package-lock.json`.

## 2026-10-11 - T-009 Cloudflare npm 10 Lockfile Compatibility

### Cause

- Cloudflare Pages used Node.js `22.16.0` and npm `10.9.2`, running `npm clean-install --progress=false` from `frontend/`.
- The npm `11.6.2` repair from T-008 produced a lockfile that npm 11 accepted, but npm 10 still rejected during clean install.
- Reproduction with npm `10.9.2` in an isolated frontend copy failed with `Missing: @emnapi/runtime@1.11.3 from lock file`.
- The missing entry was a generated peer/optional dependency selected by top-level `@napi-rs/wasm-runtime@1.1.6`; npm 10 also expected complete bundled optional metadata for `@tailwindcss/oxide-wasm32-wasi`.

### Fix

- Repaired `frontend/package-lock.json` with npm `10.9.2` under Node.js `22.16.0` using `npm install --package-lock-only`.
- The lockfile now includes the npm 10-resolved `@emnapi/runtime@1.11.3` peer/optional entry and the bundled `@emnapi/core` / `@emnapi/runtime` metadata under `@tailwindcss/oxide-wasm32-wasi`.
- No `frontend/package.json` dependency ranges, root package files, application source files, environment files, credentials, or local data files were changed.

### Validation Results

- Cloudflare failure reproduction:
  - Command: `npm clean-install --progress=false` with npm `10.9.2` in a temp copy containing only the pre-fix `frontend/package.json` and `frontend/package-lock.json`.
  - Result: failed as expected.
  - Output summary: `Missing: @emnapi/runtime@1.11.3 from lock file`.
- Frontend npm 10 clean install:
  - Command: `npm clean-install --progress=false --cache C:\ExpenseTracker\.trakoria\npm-cache` with npm `10.9.2` in a temp copy containing only the repaired `frontend/package.json` and `frontend/package-lock.json`.
  - Result: passed.
  - Output summary: `added 310 packages, and audited 311 packages in 8s`; `6 vulnerabilities (1 moderate, 5 high)` reported by npm audit.
- Root npm 10 clean install:
  - Command: `npm clean-install --progress=false --cache C:\ExpenseTracker\.trakoria\npm-cache` with npm `10.9.2` in a temp copy containing only root `package.json` and `package-lock.json`.
  - Result: passed.
  - Output summary: `added 32 packages, and audited 33 packages in 4s`; `1 moderate severity vulnerability` reported by npm audit.
- Frontend tests:
  - Command: `npm test -- --run`
  - Result: passed.
  - Output summary: `Test Files 11 passed (11)`, `Tests 67 passed (67)`.
- Frontend lint:
  - Command: `npm run lint`
  - Result: passed.
- Frontend TypeScript:
  - Command: `npx tsc -p tsconfig.json --noEmit`
  - Result: passed.
- Frontend production build:
  - Command: `npm run build`
  - Result: passed.
  - Output summary: `76 modules transformed`; built `dist/index.html`, CSS, and JS bundle.

## 2026-10-11 - T-010 Production Financial API 502 Diagnostics

### Trace

- `GET /api/secure/data` enters `backend/api.py`, verifies the bearer token through `get_current_user`, then calls `financial.dashboard_data(financial.get_financial_client(current_user))`.
- `backend/postgres/financial.py` builds a Supabase REST client from `SUPABASE_URL` and `SUPABASE_ANON_KEY`, sends the verified user's access token as the bearer token, and relies on PostgREST/RLS for user isolation.
- Dashboard data performs two PostgREST reads:
  - `GET /rest/v1/transactions?select=id,transaction_date,amount,note,type,categories(id,name,type)&order=transaction_date.desc`
  - `GET /rest/v1/budgets?select=id,amount,period,start_date,end_date,categories(id,name,type)&order=start_date.desc`

### Diagnostic Change

- Added sanitized server-side warning logs for Supabase financial storage failures.
- Logs include method, PostgREST path with filter values redacted, upstream status code, safe upstream error code/message, failure reason, and exception type where applicable.
- Logs do not include authorization headers, API keys, bearer tokens, emails, request payloads, or financial row data.
- Client-facing storage failures remain the generic `502 {"detail":"Supabase financial storage request failed."}` response.
- Backend JWT verification, RLS use, and user isolation were not weakened.

### Production Configuration And Schema Checks

- Backend production still requires `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_AUDIENCE`; values were not printed.
- `SUPABASE_URL` drives both PostgREST base URL and JWT issuer/JWKS URL derivation.
- `SUPABASE_ANON_KEY` is sent as the public `apikey`; the verified user's access token remains the bearer token for RLS.
- `SUPABASE_JWT_AUDIENCE` defaults to `authenticated`.
- Hosted schema must contain the migrated `public.categories`, `public.transactions`, and `public.budgets` tables with the queried columns and relationships from `supabase/migrations/001_initial_schema.sql`.
- No production migrations were run.

### Validation Results

- Secure financial API tests:
  - Command: `pytest -q backend\tests\test_secure_financial_api.py -rs`
  - Result: passed.
  - Output summary: `16 passed in 0.38s`.
  - Coverage added for upstream `401`, upstream `403`, missing relation, missing column, timeout, malformed JSON, and unexpected JSON shape using mocked PostgREST calls only.
- Python compile check:
  - Command: `python -m compileall backend`
  - Result: passed.
- Backend tests:
  - Command: `pytest -q backend\tests -rs`
  - Result: passed with local Supabase integration skips in the default shell.
  - Output summary: `51 passed, 4 skipped in 1.33s`.
  - Skip reason: shell did not provide `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for local-only RLS integration tests.

### Remaining Production Checks

- Deploy these diagnostics, reproduce `GET /api/secure/data`, and inspect server logs for the upstream status and safe PostgREST code/message.
- Confirm the hosted Supabase project has the expected migrations applied and PostgREST schema cache refreshed.
- Confirm Render has `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_JWT_AUDIENCE` configured for the same Supabase project that issued the frontend user's token.
- Do not consider the production issue fixed until a hosted smoke test for `GET /api/secure/data` succeeds.

## 2026-10-15 - Missing TestClient Dependency

### Investigation Findings

- The existing Windows virtual environment uses Python `3.11.9`, FastAPI `0.143.2`, Starlette `1.8.0`, pytest `9.1.1`, and AnyIO `4.15.1`.
- Neither `httpx` nor `httpx2` was installed or importable before the fix. Starlette's test client tries HTTPX2 first, then legacy HTTPX, and raises the reported collection error when both are missing.
- FastAPI's installed metadata allows `starlette>=0.46.0`; the installed Starlette satisfies that constraint. Starlette declares HTTP client dependencies under its optional `full` extra. Consequently, `pip check` passed even before the fix.
- `backend/requirements.txt` declares unpinned production dependencies and omits pytest and test HTTP clients. No Python lockfile, constraints file, or checked-in CI configuration was found. The FastAPI `0.115` badge in `Readme1.md` is not an enforceable version constraint.
- Upstream Starlette added HTTPX2 support in `1.2.0`; legacy HTTPX remains supported but deprecated. The evidence identifies a missing optional test dependency, rather than a conflict between installed HTTPX versions.
- References: https://starlette.dev/release-notes/, https://starlette.dev/testclient/, https://pypi.org/project/httpx2/.
- During investigation, collection with `--collect-only -p no:cacheprovider` exited `1` at the `TestClient` import before application imports or test fixtures ran.

### Changes

- Added `backend/requirements-test.txt`, including `-r requirements.txt`, `pytest==9.1.1`, and `httpx2==2.13.1`.
- Added Windows test installation, import validation, collection, and non-live-integration test instructions to `STARTUP.md`.
- Left `backend/requirements.txt`, application code, database configuration, and migrations unchanged.
- Initial Git status was clean; no unrelated user changes were present.

### Actual Validation Results

All commands ran from `C:\Yash Personal\Trakoria` using the existing `backend\.venv`.

- Install command: `.\backend\.venv\Scripts\python.exe -m pip install -r backend\requirements-test.txt`
  - Initial restricted execution exited `1`: `No matching distribution found for httpx2==2.13.1`.
  - Retried the same command with network access; exited `0`.
  - Installed `httpx2==2.13.1`, `httpcore2==2.13.1`, and `truststore==0.10.5`. Existing FastAPI, Starlette, and pytest versions were retained; no downgrade was performed.
- Dependency check: `.\backend\.venv\Scripts\python.exe -m pip check`
  - Exit `0`: `No broken requirements found.`
- Import check: `.\backend\.venv\Scripts\python.exe -B -c "from fastapi.testclient import TestClient; import httpx2; print('TestClient import OK')"`
  - Exit `0`: `TestClient import OK`.
- Collection: `.\backend\.venv\Scripts\python.exe -B -m pytest backend\tests -q --collect-only -p no:cacheprovider`
  - Exit `0`: `55 tests collected in 0.22s`; no test bodies or fixtures executed.
- Non-live-integration subset: `.\backend\.venv\Scripts\python.exe -B -m pytest backend\tests -q -p no:cacheprovider --ignore=backend/tests/test_supabase_rls_integration.py --ignore=backend/tests/test_secure_financial_local_integration.py`
  - Exit `0`: `51 passed in 1.55s`; `0 failed`, `0 skipped`.
  - The two live integration modules containing four tests were excluded, not skipped. SQLite tests use the existing temporary-database fixture; Supabase API tests use mocks.

### Remaining Issues And Limits

- No newly revealed collection or test failures; HTTPX2 worked with the exercised test-client usage.
- The four live Supabase integration tests were collected but not executed. No real or hosted database was modified, and no database reset was run.
- Runtime requirements remain unpinned; the test manifest does not fully lock transitive dependencies or establish clean-environment reproducibility.
- This fix addresses test collection only. The previously documented production financial API checks remain unresolved by this task.
- No commit, push, deployment, or Git history rewrite was performed.

## 2026-10-15 - Local Application Startup Verification

### Configuration And Preserved Changes

- Read `STARTUP.md`, `start-dev.ps1`, `start-dev.bat`, `backend/api.py`, `backend/config.py`, frontend package scripts, Vite configuration, and frontend API/Supabase client configuration.
- Initial Git status: modified `STARTUP.md`, modified `docs/progress/DEVELOPMENT_LOG.md`, and untracked `backend/requirements-test.txt`. Preserved all of these changes; this task only appends to this log.
- Vite explicitly uses port `5175` with `strictPort: true`. The launcher also checks backend port `8000`; the documented Uvicorn invocation serves on `127.0.0.1:8000` with no host/port override configured.
- Frontend API resolution falls back to `http://localhost:8000` when opened on localhost and `VITE_API_BASE_URL` is absent. Backend CORS defaults explicitly permit `http://localhost:5175` and `http://127.0.0.1:5175`.
- Root `.env` and frontend `.env*` files are absent. The launcher requires root `.env`, so the manual documented commands were used. `uvicorn` is not on the shell PATH; the existing virtual environment's Python module invocation was used instead.
- Presence-only backend checks found these names absent: `APP_PIN`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DATABASE_URL`, `DATABASE_URL`, `SUPABASE_JWT_AUDIENCE`, `CORS_ORIGINS`. Audience and CORS have defaults; service-role/database variables are not required for health startup or the current REST financial client.
- Vite `loadEnv('development', process.cwd(), '')` plus process environment checks found these names absent: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL`, `VITE_SUPABASE_REDIRECT_URL`, `VITE_SUPABASE_RECOVERY_REDIRECT_URL`. The API URL has a local fallback. No secret values or environment file contents were printed.

### Commands And Startup Results

- Backend import: `.\backend\.venv\Scripts\python.exe -B -c "from backend.api import app; print('Backend import OK')"` (equivalent import also executed within the presence-only inspection script): successful; `/healthz` route exists.
- Backend command: `.\backend\.venv\Scripts\python.exe -B -m uvicorn backend.api:app --reload` from the repository root.
  - Restricted execution encountered Windows multiprocessing `PermissionError: [WinError 5] Access is denied` for named pipes. The failed reloader PID `14364` was terminated using host permissions after restricted cleanup was denied.
  - Retried outside the sandbox: application startup completed successfully. Reloader PID `29468`, worker PID `20820`; backend left running for local use.
- Frontend command: `npm.cmd run dev` from `frontend` (Windows command equivalent of documented `npm run dev`).
  - Restricted execution failed with subprocess `spawn EPERM`.
  - Host retry exited `1` because port `5175` was already occupied. Host listener/process inspection confirmed the existing listener PID `18176` is this repository's Vite process. Reused it; no second frontend listener was started.
- Restricted listener discovery initially returned no listeners; host-level inspection was necessary to see the existing frontend. Actual listeners: frontend `[::1]:5175`, backend `127.0.0.1:8000`.

### HTTP And Browser Verification

- Python `urllib.request.urlopen` from the host returned `200` for `http://localhost:5175/` (HTML) and `200 {"status":"ok"}` for `http://127.0.0.1:8000/healthz`.
- Browser opened `http://localhost:5175/`: rendered the Trakoria sign-in page with `MISSING VITE_SUPABASE_URL FOR SUPABASE BROWSER CLIENT.` Browser navigation to `http://127.0.0.1:8000/healthz` visibly rendered `{"status":"ok"}`.
- Host HTTP checks with `Origin: http://localhost:5175`:
  - `GET /healthz`: `200`, expected health JSON, matching `Access-Control-Allow-Origin`.
  - `GET /api/auth/me` without credentials: expected `401`, `Missing bearer authentication token.`, matching `Access-Control-Allow-Origin`.
  - `OPTIONS /api/auth/me` with requested method `GET` and requested header `authorization`: `200 OK`, matching allowed origin, authorization header allowed.
- Direct browser evaluation could not execute fetch (`TypeError: fetch is not a function` in the browser tool's restricted evaluation scope). Therefore browser cross-origin fetch execution is not claimed; browser rendering/navigation and HTTP CORS responses were verified separately.

### Remaining Issues And Smallest Safe Fix

- Both local servers serve requests, but authenticated frontend/backend data flow remains unverified because Supabase configuration and a test session are missing.
- Configure ignored local environment files for the intended local Supabase instance: backend `SUPABASE_URL` and `SUPABASE_ANON_KEY`; frontend `VITE_SUPABASE_URL` and either `VITE_SUPABASE_PUBLISHABLE_KEY` or `VITE_SUPABASE_ANON_KEY`. Restart Vite after configuring. Do not invent credentials or change hosted settings.
- For the quick-start launcher, root `.env` must exist and the backend virtual environment must be activated so `uvicorn` resolves. Manual startup with the explicit virtual environment interpreter already works. No launcher/application changes were made.
- No authentication submission, financial requests, database resets, database modifications, migrations, commits, pushes, or deployments were performed.


## 2026-10-15 - Hosted Supabase Only For Normal Development

### Decision And Documentation Changes

- Use the existing hosted Supabase project as the default and only database/auth environment for normal development, while keeping FastAPI and Vite local on ports `8000` and `5175`.
- Do not start local Supabase, PostgreSQL containers, or Docker for Trakoria. Do not run destructive Supabase CLI commands or perform hosted settings/schema/migration/data changes during setup or ordinary test validation.
- Updated `STARTUP.md` with this policy, explicit virtual-environment startup, hosted environment variable requirements, test exclusions, and security boundaries. Removed active local-stack startup/port instructions and superseded the outdated SQLite development guidance.
- Added current-policy notices to `README.md`, `Readme1.md`, and the top of this log. Earlier local setup, reset commands, results, and next steps remain historical evidence and are superseded, including the previous startup verification's recommendation to configure local Supabase.
- Inspected both startup scripts: they start only FastAPI/Vite; the PowerShell launcher requires root `.env` and `uvicorn` on PATH and refuses occupied ports. No script change was essential. Retained `supabase/config.toml` and migrations unchanged as repository artifacts; local CLI configuration does not configure the hosted project.
- Preserved existing uncommitted `STARTUP.md`, development-log, and `backend/requirements-test.txt` work. This task changed Markdown documentation only; application and test behavior are unchanged.

### Unavailable Tests And Hosted Data Isolation

- `backend/tests/test_supabase_rls_integration.py`: three tests, `test_categories_rls_enforces_cross_user_ownership`, `test_transactions_rls_enforces_cross_user_ownership`, and `test_budgets_rls_enforces_cross_user_ownership`.
- `backend/tests/test_secure_financial_local_integration.py`: one test, `test_secure_financial_routes_deny_direct_cross_user_access`.
- All four require the unavailable local stack and are explicitly excluded from the cloud-only test command, not reported as passed or silently skipped.
- Inspection found these fixtures accept general `SUPABASE_*` variables, prefer them over `LOCAL_SUPABASE_*`, have no localhost URL guard, create users/financial rows, and delete via service-role cleanup. Do not run the unfiltered suite with hosted credentials or redirect these modules to the hosted project.
- A future hosted integration workflow requires explicit authorization, isolated test users/data, and reviewed safe cleanup. No such workflow is approved or implemented here. Local migration reset/lint and Mailpit recovery checks are also unavailable.
- Ordinary tests retain temporary SQLite fixtures, mocked JWT/PostgREST access, and static migration inspection. These do not use hosted financial data or require database containers.

### Verified Commands And Results

- `git status --short`: initial changes were `STARTUP.md`, `docs/progress/DEVELOPMENT_LOG.md`, and untracked `backend/requirements-test.txt`; preserved them.
- `git check-ignore -v --no-index .env .env.local .env.development.local backend/.env backend/.env.local frontend/.env frontend/.env.local frontend/.env.development.local`: all eight paths matched `.gitignore` rules for `.env` or `.env.*`.
- `git ls-files -- '.env' '.env.*' ':(glob)**/.env' ':(glob)**/.env.*'`: only `.env.example` is tracked; no real environment files were listed.
- Presence-only checks found `.env`, `backend/.env`, `frontend/.env`, `frontend/.env.local`, `frontend/.env.development`, and `frontend/.env.development.local` absent. No values were printed, invented, written, or overwritten.
- `.\backend\.venv\Scripts\python.exe -B -m pytest backend\tests -q -p no:cacheprovider --ignore=backend/tests/test_supabase_rls_integration.py --ignore=backend/tests/test_secure_financial_local_integration.py`: exit `0`, `51 passed in 1.33s`, `0 failed`, `0 skipped`; four unavailable integration tests excluded.
- Reviewed the documentation diff and searched `STARTUP.md` for local-stack commands/ports: active Supabase CLI startup instructions and local Supabase service URLs removed.

### Security And Remaining Limits

- Root `.env` needs approved existing hosted `SUPABASE_URL` and `SUPABASE_ANON_KEY`; frontend `.env.local` needs `VITE_SUPABASE_URL` and a public publishable/anonymous key for the same project. Existing missing-configuration blockers remain until the owner supplies approved values.
- Public frontend values only may use `VITE_`; service-role keys, database passwords, signing secrets, and OAuth secrets must remain out of frontend configuration. Do not add service-role/direct database credentials just to start the app or run ordinary tests.
- Restart Vite after configuration changes; use already approved hosted callback/recovery URLs. Hosted redirect settings and authenticated live functionality were not verified or changed in this task.
- Policy and explicit test-command exclusions are documented safeguards; `pytest.ini` and integration fixtures remain unchanged. Bare full-suite execution with hosted credentials remains unsafe and is prohibited by the developer instructions.
- No Docker, Supabase CLI, local database service, hosted API/database mutation, migration, reset, commit, push, or deployment was run in this task.

## 2026-10-15 - TRK-BUG-001 Sanitized Storage Warning Diagnostics

### Implementation

- Changed application code only inside `backend/postgres/financial.py::_log_storage_failure()`.
- The warning message now includes allowlisted method, table, numeric upstream status, known upstream error code, fixed failure reason, and allowlisted exception class. Safe structured diagnostic attributes are retained.
- Paths are reduced to `transactions`, `budgets`, or `categories`. Queries, fragments, row identifiers, unrecognized paths, and full URLs are never rendered.
- Removed upstream message text from the log record. Headers, keys, tokens, exception text, payloads, and response bodies are not attached or rendered.
- Invalid methods, paths, and reasons become `unknown`; absent/invalid statuses, unapproved error codes, and unapproved exception classes render as `none`. Numeric status validation rejects booleans. Diagnostic parsing errors cannot replace the original storage failure.
- Known upstream codes use a finite allowlist; new or unknown codes are deliberately omitted pending review.
- Client-facing error status/body, request operations, authentication, and financial transformations remain unchanged. No other application function was edited.
- Updated directly related tests in `backend/tests/test_secure_financial_api.py` for table-only attributes and omission of upstream messages. Added formatted-warning safety, path stripping, malformed/absent input, defensive parsing, and second-dashboard-read failure coverage.

### Actual Validation

- Targeted command: `.\backend\.venv\Scripts\python.exe -B -m pytest backend\tests\test_secure_financial_api.py -q -p no:cacheprovider`.
  - First run: `1 failed, 54 passed in 0.84s`; a new assertion incorrectly prohibited Python's ordinary log-record `message` attribute. Corrected that assertion and reduced redundant malformed-input parameter combinations.
  - Final run: exit `0`, `34 passed in 0.46s`; `0 failed`, `0 skipped`.
- Isolated backend command: `.\backend\.venv\Scripts\python.exe -B -m pytest backend\tests -q -p no:cacheprovider --ignore=backend/tests/test_supabase_rls_integration.py --ignore=backend/tests/test_secure_financial_local_integration.py`.
  - Exit `0`: `69 passed in 1.40s`; `0 failed`, `0 skipped`. Four live integration tests were excluded, not skipped.
- `git diff --check`: passed.
- Tests used mocked upstream calls and existing temporary SQLite fixtures; no real Supabase requests or writes were made.

### Example And Limits

`Supabase financial storage request failed method=GET table=transactions status=400 code=42703 reason=http_error exception=none`

This is an illustrative mocked warning, not evidence of the live upstream failure. Local and production root causes remain unconfirmed. No live authenticated dashboard verification, production configuration change, deployment, commit, push, schema change, Docker/local Supabase command, or financial-data operation was performed. Existing uncommitted documentation and test-manifest work was preserved.

## 2026-10-20 - Local Supabase migration preparation (unexecuted)

### Changes

- Kept `supabase/migrations/001_initial_schema.sql` byte-for-byte unchanged. Raw SHA-256 before and after: `6CE738D7213CCC99ED7A6B1E487DCA1817680ECB34ED7D623849829CB1159FBE`. It still has no Git diff.
- Added complete `supabase/migrations/002_foundation_hardening.sql`: PG17/postgres owner prerequisites, trusted function search paths and security modes, ordinary-client EXECUTE restrictions, authenticated category SELECT-only access, transaction/budget owner policies and explicit CRUD grants, income Other defaults, and effective privilege assertions.
- Preserved existing `service_role` access pending dependency review. 002 snapshots effective table/column/function privileges, restores only previously available rights lost through PUBLIC revocation, and checks equivalence. The snapshot is transaction-local. The role's privileged arbitrary-user seeder access may remain: its administrative dependency/security disposition is still a hosted-execution blocker. No global default ACLs or schema/object owners are changed.
- Added `supabase/review/003_backfill_default_categories.sql.draft` outside runnable migrations, plus `preview_default_categories.sql`. Both use the same 14-category set. Scope is all Auth users at statement time, subject to separate preview/scope/volume approval. Matching user-defined categories are preserved. No all-user backfill is included in 002 or the initial CLI plan.
- Added `supabase/tests/test_migration_package.py` and `docs/SUPABASE_MIGRATION_CHECKLIST.md`. The checklist includes pinned CLI commands (not run), two-project containment, role/history limitations, preflight/postflight checks, backfill approval, failure recovery, configuration cutover and duplicate-write safeguards.

### Actual local validation

- Ran with `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1`: `.\backend\.venv\Scripts\python.exe -B -m pytest supabase/tests/test_migration_package.py -q -p no:cacheprovider --confcutdir=supabase/tests`.
- Result: exit `0`, `18 passed in 0.05s`; no failed or skipped tests.
- These are SQL source-contract tests only, with socket connections blocked. They avoid backend conftest/application imports, do not load application configuration, and do not parse or execute SQL. They check baseline preservation, backfill discovery exclusion, category consistency, trusted paths/owner contracts, ACL preservation/restrictions, owner policies and insert-only backfill structure.
- `git diff --check`: passed before this appended log entry; final whitespace validation is reported in the task result.
- No PostgreSQL parser/runtime, live RLS/ACL checks, signup trigger execution or hosted behavior was tested. The broader backend and four live integration tests were not run.

### Remaining approvals and limits

- Hosted execution remains NO-GO pending coordinated wrong-project traffic containment and intended-project Data API containment, complete ACL/service-role dependency conclusions, pinned runner/effective-role assurance, remaining Auth/index prerequisites and recovery review.
- The CLI commits migration files separately: 001 can remain committed/recorded when 002 fails. A guard in 002 does not establish the pre-001 connection role. Keep containment until verification; do not apply SQL statement-by-statement.
- Backfill promotion/application requires separate approval after aggregate preview. Render/frontend configuration changes and any isolated signup/financial-write tests require their own approval after database readiness.
- No SQL, Supabase CLI, network/database connections, hosted tests, migration application, Render/Cloudflare settings change, deployment, commit, push, reset or history rewrite was performed. Existing uncommitted work was preserved.

## 2026-10-20 - Approved internal-function EXECUTE correction (local only)

### Approved security boundary and changes

- Supersedes the earlier pending service_role function exception above. The user approved removing service_role EXECUTE on all five internal foundation functions while preserving its existing table/column administrative access.
- Updated `supabase/migrations/002_foundation_hardening.sql`: service_role is a function-revocation target; function rights are removed from the preservation snapshot, restoration loop and baseline-equivalence comparison. Existing table/column snapshot/restoration behavior is retained.
- Effective function denial now enumerates all five pg_proc objects independently of the narrowed snapshot and checks anon, authenticated, authenticator and service_role. Unexpected inherited EXECUTE aborts 002. This avoids a vacuous denial check after removing function rows from the snapshot.
- Explicit postgres execution grants on all five functions and category SELECT/INSERT remain intact. Static inspection confirms the unchanged Auth trigger invokes the definer handler, whose qualified helper call executes in the shared trusted postgres owner context. Trusted search paths, role/ownership guards, RLS policies and per-file transaction assumptions are unchanged. Runtime signup/ACL behavior is not verified.
- Updated package tests and `docs/SUPABASE_MIGRATION_CHECKLIST.md` to remove the obsolete privileged seeder exception and require service_role denial alongside ordinary API roles. No new prerequisite was introduced; the existing effective-privilege model now enforces the approved decision.

### Actual validation

- With `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1`, ran `.\backend\.venv\Scripts\python.exe -B -m pytest supabase/tests/test_migration_package.py -q -p no:cacheprovider --confcutdir=supabase/tests`: exit `0`, **20 passed in 0.09s**, no failed or skipped tests.
- Ran `backend/tests/test_supabase_foundation.py --noconftest -q -p no:cacheprovider` through `pytest.main` using the same Python interpreter with `-B`, plugin autoload disabled, socket create_connection/connect/connect_ex blocked, and sqlite3.connect blocked before importing pytest: exit `0`, **12 passed in 0.09s**, no failed or skipped tests. This avoids backend conftest/application imports and all database fixtures.
- These 32 checks are offline source/configuration regression tests. No SQL parser or PostgreSQL runtime was invoked; no SQL, database connection or hosted behavior was validated. API tests that use SQLite fixtures and all live integration tests were not run.
- Raw SHA-256 verification for 001, the 003 draft and its preview, plus final whitespace/diff checks, are recorded in the task result. No changes were made to those files.

### Remaining execution boundary

- Hosted execution remains NO-GO pending review/approval of the exact migration plan, pinned runner/effective-role assurance, remaining Auth/index/effective ACL prerequisites, coordinated two-project containment and recovery. The service_role internal-function removal decision itself is resolved and does not need another approval.
- Backfill scope/volume and application remain separately gated by the aggregate preview. Render/frontend cutover and any isolated hosted signup/write tests retain their later approval gates.
- No SQL or database connections, Supabase commands, Docker/local Supabase, hosted configuration changes, deployments, commits, pushes or history changes were performed. Every unrelated existing change was preserved.


## 2026-10-21 - Post-migration category repair and production-readiness review

### Confirmed results supplied by the operator

- Migrations `001_initial_schema.sql` and `002_foundation_hardening.sql` were successfully applied to the existing hosted Supabase project. The operator reports read-only verification of financial tables, RLS policies, triggers, and reviewed table/function privileges. This supersedes earlier pending-migration status for those two migrations; this review did not reconnect to Supabase or independently rerun those checks.
- The affected signed-in account lacked all 14 expected default category combinations. An account-scoped repair was executed by the operator, and its postflight verified all 14 combinations. No all-user backfill application is established by this evidence; `supabase/review/003_backfill_default_categories.sql.draft` remains an all-user draft.
- The local dashboard loads without errors, and local `POST /api/secure/budgets` now returns HTTP 200. Local transaction creation was previously reported successful. These are operator-confirmed observations, not browser or live HTTP verification performed during this review. Refresh persistence and a fresh post-repair transaction smoke test remain pending.

### Root cause and source assessment

- The confirmed local 422 was caused by absent account-owned default category rows. `create_budget()` calls `_find_category(category, "expense")` before posting a budget; the lookup reads RLS-visible categories and requires a case-insensitive name and exact type match. An empty result produces `Invalid transaction category` before the budget insert. BudgetManager offers fixed expense category names even when corresponding database rows are absent.
- Migration 001 seeds defaults only after INSERT on `auth.users`; applying the trigger does not initialize existing users. Migration 002 updates the trusted helper to 14 defaults, including income Other, but performs no existing-user backfill. Sign-in, dashboard refresh, and budget creation do not initialize categories. Dashboard reads can succeed with empty transactions/budgets without resolving a category.
- Other existing Auth accounts may still have missing defaults; no count or claim about specific other accounts is verified. Accounts initialized under 001 alone may also lack income Other. New Auth users inserted after 002 should receive 14 combinations through the trusted trigger, but this review did not test a new signup.
- The current financial REST client sends the configured public API key plus the verified user's bearer token, derives inserted ownership from the verified subject, and relies on RLS. It does not call internal functions via RPC or use a service-role/direct database connection for these routes.
- Source-level schema/grant compatibility: 001 supplies the queried columns and category foreign-key relationships; 002 grants authenticated category SELECT, financial-table CRUD, and public-schema USAGE with owner policies. Its trusted signup path retains postgres privileges while direct API execution of internal functions is denied. The operator's local budget HTTP 200 supports the repaired account's write path. These findings establish no inherent missing-grant requirement for the current routes, not verification of deployed Render code/configuration or hosted signup behavior.

### Smallest local smoke-test sequence (planned, not executed here)

1. Use the repaired account on the existing local frontend/backend. Load the dashboard and inspect `GET /api/secure/data` for HTTP 200. Hard-refresh and confirm a fresh successful GET and the same persisted records; a rendered shell alone is insufficient. Keep the selected month/date filters consistent.
2. Reuse the already successful transaction and budget if identifiable. On a fresh GET after a hard-refresh, confirm each appears exactly once with the intended category, amount, date and budget period/start date. This is the smallest persistence check and avoids redundant writes.
3. If a fresh creation test is needed, have the operator enter one intended expense transaction and one intended budget, one at a time. Expect HTTP 200 from each POST and the follow-up dashboard GET. Use an unused `(category, period, start_date)` budget combination. Hard-refresh after each write and confirm exactly one matching record. This local frontend uses hosted Supabase; local UI writes are hosted writes and were not performed during this task. Do not generate disposable real-account financial data merely to test the UI.
4. For existing-user initialization, use the previously reviewed read-only authenticated category check: confirm the repaired account's ten expense and four income name/type combinations exactly once. Record that repeated sign-in/refresh reads existing defaults rather than backfilling other accounts. Other-account review or new-signup testing requires a separate appropriately scoped workflow; no global backfill is implied.

### Production verification checklist (all pending)

- At `https://trakoria.pages.dev`, sign in with the repaired account and confirm requests actually reach `https://trakoria-api.onrender.com`. Check authenticated identity and `GET /api/secure/data` for HTTP 200, then hard-refresh and confirm server-backed persistence. Do not copy headers, tokens, cookies, full financial responses, or unsanitized HAR files.
- Verify the deployed frontend API base and Supabase project match the intended backend/project; verify Render configuration presence/project alignment privately. Current backend CORS defaults allow local origins only, so the production origin must already be explicitly configured. Audience/issuer/JWKS verification must match the user's token; the verifier supports RS256/ES256. No environment values or deployment state were read or changed here.
- After the read-only production check passes, the operator may create one intended transaction and one intended, nonduplicate budget. Confirm HTTP 200, successful follow-up dashboard GET, and persistence after hard-refresh. Reuse the locally created records for production read verification first if the same account/project is in use. Production writes were not authorized for this review and were not performed.
- If a 502 remains, first distinguish the app JSON storage-error response from an infrastructure/proxy response. Record only endpoint, HTTP status, UTC timestamp and available nonsensitive request identifier. Inspect matching Render logs using the deployed sanitized diagnostic format: method, table, upstream status, allowlisted code, fixed reason and exception class. Verify deployed code contains the current sanitization before relying on it; do not share older raw upstream messages or request/response data.
- Diagnose from evidence: upstream 401/403 suggests project/key/token/privilege alignment; 42501 suggests permissions/RLS; 42P01/PGRST205 or 42703 suggests missing relation/schema cache or column mismatch; PGRST200-family relationship errors suggest relationship/cache metadata; 23505 suggests duplicate uniqueness (including an existing budget tuple). Timeout/connection failures require network/service investigation. These are diagnostic leads, not established production causes; inspect only the indicated area through read-only checks before proposing changes.
- A category lookup with no match yields 422, not proof of an upstream 502 cause. The earlier production 502 root cause remains unconfirmed until reproduced or shown resolved. A health response alone does not establish authenticated financial readiness.
- After any ambiguous write failure or timeout, read/reload first to establish whether it persisted. Do not blindly retry POSTs: a committed-but-unacknowledged transaction can be duplicated, and a budget retry can hit its unique index. Existing mutation callbacks POST and then refresh; a refresh failure does not prove the POST failed.

### Isolated automated validation actually performed

- Ran only `backend/tests/test_secure_financial_api.py`, `backend/tests/test_auth_jwt.py`, `backend/tests/test_supabase_foundation.py`, and `supabase/tests/test_migration_package.py` using `backend/.venv/Scripts/python.exe -B`, in-memory `pytest.main`, and arguments `-q -p no:cacheprovider --disable-plugin-autoload` (final run additionally used `--tb=short`). No test or application source was edited.
- The process-local harness blocked external socket connections before pytest/application imports and allowed SQLite only in temporary synthetic fixture paths (or memory). The corrected guard permits only Python's internal `socket.socketpair` connection needed by the Windows asyncio wakeup mechanism; it does not allow arbitrary localhost HTTP or Supabase requests. These guards did not alter persistent environment variables or app configuration.
- Initial harness run: exit 1, 22 failed / 56 passed / 19 warnings in 6.95s. Its overly broad socket guard blocked the internal Windows asyncio socket pair used by TestClient; this was a validation-harness failure, not evidence of a financial API regression.
- Corrected harness, same four modules: exit 0, **78 passed in 1.46s**, no failures or skips. Tests cover mocked bearer/owner routing, financial CRUD responses, storage-error/secret-safe diagnostics, JWT validation, and static migration/grant/default contracts. They do not prove live database ACLs, durable PostgREST persistence, new-user trigger execution, browser behavior or production readiness.
- No live integration modules, frontend tests, browser checks, authenticated local HTTP calls, or production requests were run. Automated tests used only mocked upstream data, synthetic JWT fixtures and temporary synthetic SQLite rows; no real financial data was used. No SQL or Supabase CLI commands were run against a database.

### Remaining risks and next action

- Production dashboard, transaction and budget behavior remains pending after the schema/category repair; deployed revision, environment alignment, CORS, service reachability and PostgREST metadata have not been inspected live. Other existing accounts may still require separately reviewed category initialization.
- Source limitations relevant to smoke-test interpretation: dashboard budget spending currently sums all returned expense transactions matching a category, without filtering by the budget's date range. Multiple budget periods for the same category are flattened in `config.budgets`; `budgetItems` retains individual rows. Persistence smoke tests should not be mistaken for validation of period-specific financial calculations.
- Single recommended next action: have the operator perform the read-only authenticated production dashboard load and hard-refresh check with the repaired account, recording HTTP status and sanitized diagnostics if it fails, before attempting production writes.
- Only this development log was appended during this task. Existing uncommitted application, test, documentation and migration-review work was preserved. No migration, hosted write, SQL execution, environment/configuration/deployment change, deploy, commit, push, reset or Git history rewrite was performed.


## 2026-10-21 - Safe local commit review (nothing staged or committed)

### Scope and preservation

- Reviewed the six modified tracked files and six untracked files present at the start of this task. The index was empty. All existing work is retained; this task only appends this review entry to the log.
- Proposed first commit: the existing `backend/postgres/financial.py` diagnostic sanitizer, its matching `backend/tests/test_secure_financial_api.py` changes, and selected diagnostic/review entries from this log. Do not stage this entire mixed-history log automatically; unrelated startup/migration/history entries belong with their respective later commits. Explicit user approval is required before staging or committing.
- Defer general documentation changes (`README.md`, `Readme1.md`, and policy portions of `STARTUP.md`) to a documentation commit. Defer `backend/requirements-test.txt` and the matching test-setup portions of `STARTUP.md` to a test-tooling commit.
- Defer the coherent migration/security package to its own commit: `supabase/migrations/002_foundation_hardening.sql`, `supabase/tests/test_migration_package.py`, `docs/SUPABASE_MIGRATION_CHECKLIST.md`, and both existing review SQL artifacts. The all-user `003_backfill_default_categories.sql.draft` remains inert outside migrations; it is not the one-account repair and must not be executed or promoted as part of a code commit.

### Migration representation and security review

- Migration 001 remains tracked and unchanged against HEAD after line-ending normalization. Its raw SHA-256 remains `6CE738D7213CCC99ED7A6B1E487DCA1817680ECB34ED7D623849829CB1159FBE`.
- Migration 002 is present in the working tree but absent from HEAD. It must eventually be tracked in the separately reviewed migration package to represent the operator-reported applied schema. Offline inspection cannot independently prove that the hosted applied SQL/history exactly matches this copy. Do not rename, rewrite, or rerun applied migrations to reconcile repository tracking.
- Operator confirmation remains the evidence for successful hosted 001/002 application, the current account's 14-category repair, local dashboard/transaction/budget success, production dashboard success, and production budget 502. The older pre-execution checklist is historical review guidance, not a current instruction to reapply migrations; clarify its status in a separately approved documentation update.
- `_log_storage_failure()` uses finite method/table/reason/code/exception allowlists and a validated numeric status, renders them in ordinary warning text, and retains only sanitized structured fields. Query strings, paths containing identifiers, arbitrary upstream messages/details, request headers, tokens, payloads, financial records and exception text are not emitted by this helper. No traceback is attached. Unknown diagnostic values are suppressed or reduced to fixed placeholders.
- The old `_safe_upstream_error()` helper remains defined but is not used by the current logging path; no unrelated dead-code cleanup was performed. No logger-routing change was added. Actual production warning visibility and deployed revision remain unverified.
- A limited pattern scan of added tracked lines and all untracked text found zero private-key, literal JWT, Supabase secret-key, GitHub-token, or credential-bearing URL matches. This is a limited scan, not a universal secret-detection guarantee. Only `.env.example` is tracked among environment-file names; no environment contents were read or printed. No generated/data file appeared among the untracked candidates. Test fixtures contain synthetic examples, not hosted financial records.

### Tests actually run

- Used the existing `backend/.venv/Scripts/python.exe -B -` with an in-memory harness, calling `pytest.main` with:
  `backend/tests supabase/tests/test_migration_package.py --ignore=backend/tests/test_supabase_rls_integration.py --ignore=backend/tests/test_secure_financial_local_integration.py -q -p no:cacheprovider --disable-plugin-autoload --tb=short`.
- The process-local harness blocks external sockets before application/test imports, permits only Python's internal Windows `socketpair` wakeup connection, and permits SQLite only in temporary synthetic fixture paths or memory. It does not change persistent environment variables or configuration and was not saved as a file.
- Result: exit 0, **89 passed in 1.57s**, no failures or skips. Both live integration modules (four tests) were excluded, not reported as passed. This covers the isolated backend suite and offline migration source contracts; it does not execute PostgreSQL or prove live production behavior.
- `git diff --check` passed before this append; final post-append validation is reported in the task result. Git emitted the existing LF-to-CRLF informational warning for this log. No frontend source changed; frontend tests/build were not run.

### Unresolved production issue and approval boundary

- Production budget 502 root cause remains unresolved. The diagnostic change does not change budget writes or fix budget creation. Duplicate uniqueness conflicts, permissions, connectivity and response failures remain possible until correlated read-only production evidence identifies the cause. Check whether the attempted write persisted before any retry.
- Proposed first commit message: `fix: render only allowlisted financial storage diagnostics`.
- Local branch remains main; the user reports Auto-Deploy enabled on both hosting providers. A future push can cause deployment depending on configured branch/path filters, which have not been independently verified. Local commit preparation is not authorization to push.
- No staging, commit, push, deployment, migration execution, hosted connection, database mutation, configuration change, reset, discard, or history rewrite was performed. Stop for explicit approval of the exact scope before any index or commit operation.

## 2026-10-21 - T-010.3 Supabase Data API grants audit

### Findings and changes

- Reviewed both runnable migrations, every other Supabase SQL artifact, local API configuration, frontend Supabase usage and backend financial PostgREST operations. Full table/object audit and source-vs-hosted distinctions: `docs/SUPABASE_DATA_API_GRANTS_AUDIT.md`.
- Verified Supabase's official announcement: https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically. October 30 changes newly created public-table grants; existing objects retain grants. SQL ACLs and row-level policies are separate requirements.
- 001 has no explicit table grants. Existing 002 already grants authenticated SELECT on categories and SELECT/INSERT/UPDATE/DELETE on transactions and budgets, with schema USAGE. It denies anon financial access, removes category-write policies, retains nine authenticated owner policies, and asserts effective table/column rights. No extra grants migration is needed after the complete migration chain.
- Five internal functions have restricted EXECUTE and trusted search paths after 002; trigger/signup paths remain internal. service_role table/column rights are preserved by 002, and its internal-function EXECUTE is denied. No app RPC/view/sequence dependencies were found. UUID IDs require no sequence grants. Financial requests carry user JWTs; the public API key does not justify anon table privileges.
- Kept both migration files unchanged. 001 raw SHA-256 remains `6CE738D7213CCC99ED7A6B1E487DCA1817680ECB34ED7D623849829CB1159FBE`. Historical 001 is deliberately covered by 002; new table migrations must bundle explicit minimum grants, RLS and policies in their creation file.
- Set local-only `supabase/config.toml` API `auto_expose_new_tables = false`, so a future disposable reset exercises the upcoming grant defaults. This does not apply configuration or SQL to any database.
- Added `supabase/tests/test_data_api_grants.py` for inventory, local grant defaults, future table grant/RLS/policy bundling, absent sequence dependence, prohibited blanket/anon grants and catalog-only audit safety. Added `supabase/tests/data_api_grants.test.sql` with eight catalog-only pgTAP assertions for a disposable local PG17 stack.
- Added `supabase/review/data_api_grants_audit.sql`: manual read-only effective table/column/schema/function privilege and policy inventory, with no financial-row queries. Updated `docs/SUPABASE_MIGRATION_CHECKLIST.md` to link the audit and future-migration contract.

### Exact validation results

- `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1`, `backend/.venv/Scripts/python.exe -B -m pytest supabase/tests -q -p no:cacheprovider --confcutdir=supabase/tests --tb=short`: exit 0, **26 passed in 0.11s**, zero failures/skips. Socket connections blocked; no application/conftest/dotenv imports.
- `backend/tests/test_supabase_foundation.py` via in-memory `pytest.main` using the same interpreter, `--noconftest -q -p no:cacheprovider --disable-plugin-autoload --tb=short`: exit 0, **12 passed in 0.04s**, zero failures/skips. Socket create_connection/connect/connect_ex and SQLite connections blocked before test imports.
- Python `tomllib` schema-configuration parse/assertion: passed, `TOML validation: explicit-grant local mode enabled`.
- `git diff --check`: exit 0. Only Git's informational LF-to-CRLF warning for the checklist was emitted before this append.
- `docker version --format '{{.Server.Version}}'`: failed to connect to `dockerDesktopLinuxEngine`; named pipe absent. No running local PostgreSQL stack was available. Reset, PostgreSQL SQL parsing/execution, live schema lint, eight pgTAP checks and JWT/PostgREST isolation checks were **not run**. Offline checks are source contracts, not runtime ACL verification.
- Existing backend live integration modules were excluded. They accept a generic SUPABASE_URL, and category tests/fixtures still expect authenticated category INSERT from 001, which conflicts with 002's intended read-only category contract. Align them and enforce an isolated target before reuse; never point them at production financial data.

### Recommended production action and boundaries

- No emergency grant or migration solely because of the email. Hosted ACLs/history remain unverified. Have an operator inspect the intended project's metadata with the read-only audit: if 002 is installed and matches, no action is needed on existing financial tables. If only 001 or drift is present, review the existing 002 package/prerequisites or a targeted forward correction before a separately authorized rollout. Do not replay 001, blanket-grant anon or infer hosting state from local history.
- Remaining release verification: disposable local PG17 reset with explicit-grant mode, pgTAP checks, and synthetic two-user PostgREST tests including signup, denied anon/category writes, owner-reassignment rejection and cross-user isolation. No production financial rows are needed.
- Files changed for this task: `supabase/config.toml`, `supabase/tests/test_data_api_grants.py`, `supabase/tests/data_api_grants.test.sql`, `supabase/review/data_api_grants_audit.sql`, `docs/SUPABASE_DATA_API_GRANTS_AUDIT.md`, `docs/SUPABASE_MIGRATION_CHECKLIST.md`, and this development log.
- No hosted connection, production SQL, production-data test, Render environment change, JWT/RLS weakening, staging, commit, push or deployment was performed.

### T-010 grants/RLS remediation — 2026-10-21

- Rechecked grants-audit worktree, branch codex/supabase-grants-audit and HEAD df0365d4d91a79978d89a62c2a01ac433e51678c; no staged changes. Incoming work was preserved.
- Corrected the seeder premise: neither 001 nor 002 adds an inline caller-ID check. 002 relies on API EXECUTE denial, postgres ownership, trusted search paths and the Auth-trigger chain. New static tests cover those controls and exact category SELECT / transaction-budget CRUD expectations. Both migrations remain unchanged; installation remains unknown.
- Added explicit local-test opt-in and dedicated settings, numeric-loopback URL checks, disabled proxies/redirects and backend/JWKS transport guards. Hosted/non-loopback configuration fails before mutation; generic keys are not fallbacks. Category setup now reads signup-seeded defaults and checks ownership; category-write tests require denial. Signup IDs are registered before signin for partial-setup cleanup. No permissions or RLS changed.
- Updated both audit reports with before/after evidence, exact commands and runtime limits. Changed two integration modules; added their shared safety helper and two dependency-free offline test modules. No config, SQL or production-code changes.
- `python -B -m unittest discover -s supabase/tests -p test_local_supabase_safety.py -v`: exit 0, final 18 passed, 0 failed/skipped, 0.029s. Earlier 16-test iteration passed; do not add it to totals.
- `python -B -m unittest discover -s supabase/tests -p test_foundation_security_contracts.py -v`: exit 0, 12 passed, 0 failed/skipped, 0.022s.
- `python -B -m unittest discover -s supabase/tests -p test_grants_policy_contracts.py -v`: exit 0, 11 passed, 0 failed/skipped, 0.011s. Total: 41 distinct offline tests, synthetic/mock/source-only.
- `$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = '1'; python -B -m pytest supabase/tests -q -p no:cacheprovider --confcutdir=supabase/tests --tb=short`: exit 1, No module named pytest; no tests collected/executed. No full pytest/integration suite passed.
- SQL execution, pgTAP, signup/trigger/JWT behavior, actual two-user/anon isolation, hosted installation and ACL drift remain unverified. Loopback cannot identify a deliberately configured local tunnel; future targets must be disposable with local-only keys. Existing application/conftest/dotenv imports were not exercised.
- No services, database/hosted requests, credential inspection, staging, commits, pushes or deployment. Verdict: STATIC AUDIT COMPLETE for authorized offline remediation, not a runtime-security approval. Only this subsection was appended; unrelated log bytes are preserved.

## 2026-10-21 - T-010.4 Production auth redirect and startup latency diagnostic report

### Scope and conclusion

- Audit only, local HEAD `df0365d`. No application source or existing test was changed. Earlier T-010.3 changes are preserved. Temporary mocked probes/build output were removed after measurement; a review-only text copy of the probe source is saved outside the repository at `C:/Users/Vishal/.codex/visualizations/2026/10/21/01a15c79-bfed-7c21-8528-903ce4f701af/T0104-auth-diagnostic-probes.tsx.txt`.
- The current production mobile-loop root cause is **not established**. Local source/probes establish callback/error/recovery races and unnecessary authentication work, but no real mobile OAuth session, deployed revision, provider configuration or authenticated hosted timing was inspected. The historical `UNABLE TO EXCHANGE EXTERNAL CODE: 4/0A` error is not treated as the current cause.
- The apparent incomplete effect in the first broad source read was ruled out by a focused reread and successful TypeScript/build validation. There is no confirmed AuthProvider syntax defect.

### Exact source sequence and navigation

1. `frontend/src/main.tsx:12` renders App in StrictMode. `frontend/src/App.tsx:121` mounts one AuthProvider around all routes. There is no browser-history subscription/router; AppRoutes at line 109 selects exact `/auth/callback`, exact `/auth/recovery`, or AuthenticatedShell from pathname.
2. `frontend/src/services/supabase.ts:60` validates public config; `createSupabaseBrowserClient` at line 67 caches one client per normalized configuration. Auth options enable autoRefreshToken, detectSessionInUrl and persistSession. Actual SDK initialization is asynchronous; return from createClient does not mean session restoration is finished.
3. `frontend/src/auth/AuthProvider.tsx:40` starts client creation, one getSession per mount and one onAuthStateChange subscription. Both the promise and events can set session/loading. Cleanup invalidates the restoration callback and unsubscribes. The listener is synchronous and does not await another Supabase auth API.
4. No session: getSession/event completes auth loading; `useTransactions` clears its loading state without an API request because token/identity are absent; AuthenticatedShell renders AuthPanel. It does not wait for Render or `/api/auth/me` before displaying sign-in.
5. Stored session: the SDK restores/refreshes as necessary, provider sets session and runs its token-keyed identity effect at line 93. `/api/auth/me` must verify the JWT before backendIdentity is populated. The effect ignores superseded identity results via verificationSequence. The shell shows AccountBoard while verification is pending/failed. Once identity is available, `useTransactions` requests `/api/secure/data`; a storage 502 is a separate stage and does not automatically sign out or initiate OAuth.
6. Email/password: AuthPanel.handleSubmit calls provider.signIn/signUp, then SDK session/events feed the same identity path. Google: AuthPanel.handleGoogleSignIn -> provider.signInWithGoogle at line 169 -> SDK signInWithOAuth -> Supabase authorize/provider flow -> configured callback. redirectUrl chooses VITE_SUPABASE_REDIRECT_URL verbatim if truthy, otherwise current origin + `/auth/callback`.
7. Installed `@supabase/supabase-js` and `@supabase/auth-js` are 2.117.3. `supabase-js/src/lib/constants.ts:44` defaults flowType to **implicit**; the app does not override it. SDK `_initialize` owns URL-session detection. Implicit callbacks validate the returned token through the SDK user endpoint, save the session and clear the hash. If a PKCE flow is configured, the SDK owns its exchange. No application exchangeCodeForSession/getUser call or second callback exchange handler exists. Do not infer an app PKCE-verifier failure from the historical Google external-code error; identify the deployed flow first.
8. `frontend/src/pages/AuthCallbackPage.tsx:29` waits for !loading + session + no URL callback error, then calls defaultRedirectTo -> window.location.replace('/'). This is a full document reload; it discards the in-memory client/provider and restores the persisted session again at root. The callback does not wait for identity verification, although its surrounding provider also starts that verification.
9. Recovery: provider.resetPassword uses the separate recoveryRedirectUrl (`/auth/recovery` fallback). urlHasRecoveryMarker and PASSWORD_RECOVERY set the recovery flag. PasswordRecoveryPage requires session AND that flag, calls updatePassword and explicitly signs out before returning to sign-in. App routes keep callback and recovery pages separate, but provider resets the recovery flag on every auth event.

### Evidence-backed findings and smallest proposed fixes (not implemented)

| Finding | Evidence and limit | Smallest proposed correction |
| --- | --- | --- |
| Callback can display success forever with no session | Existing callback test explicitly expects `Session restored. Redirecting...` with a null session and no navigation. Temporary probe advances 60 synthetic seconds: still no error/retry. This is a confirmed local UI defect, not proof of a redirect cycle. | Render a terminal missing/expired-session error with a safe return/retry action when restoration completes without a session. |
| Callback completion is not idempotent | Probe emits two new same-token session objects after restoration: redirect callback called 3 times while identity helper called once. Real navigation may unmount the page before later events; repeated real HTTP redirects were not measured. | Guard completion so it runs once per callback mount. |
| Full callback reload repeats startup/identity work and can lose memory-only sessions | Controlled callback-to-root remount restores twice and verifies twice for the same token. On a real navigation the first identity request may be canceled before transmission. A further installed-SDK probe with denied storage and a mocked implicit callback established a callback session but lost it in a simulated new root document. Storage denial on an actual affected phone remains unverified. | Move callback completion into reactive route state under the existing provider and update history without reloading the document. Do not merely revert to history.replaceState without state: the earlier development log records why that failed. |
| Initial restore can overwrite a newer event | Deferred getSession returns null after SIGNED_IN; probe observes a valid session replaced by null. The provider has no restore-generation check. This is confirmed for the injected ordering; occurrence with the deployed SDK/browser is unproven. | Ignore a restore result superseded by a newer auth event, or consolidate initialization into one ordered state source. |
| Recovery mode is cleared by unrelated events | PASSWORD_RECOVERY -> TOKEN_REFRESHED on a clean `/auth/recovery` URL changes isPasswordRecovery true -> false. SDK clears callback hashes, and PasswordRecoveryPage consequently rejects an otherwise present session. Existing mocks do not emit these events. | Retain recovery mode for that recovery session across INITIAL_SESSION/SIGNED_IN/TOKEN_REFRESHED/USER_UPDATED; clear on signout or explicit recovery completion. |
| Identity request has no application timeout/cancellation | `frontend/src/services/api.ts:37` uses fetch without AbortSignal/time budget; real helper with a pending mock stays unresolved for 60 synthetic seconds. Provider catches settled failures, but a pending request keeps account verification pending. Initial getSession also has no rejection catch or app deadline; the outer try only catches synchronous errors. | Add bounded identity cancellation and retryable error state; cancel superseded/unmounted work and handle asynchronous restore rejection. Preserve session and JWT verification. |
| Backend JWKS cache is discarded for every protected request | `backend/auth.py:69` constructs a verifier on every get_current_user call; its constructor creates a new PyJWKClient. Two synthetic signed requests caused 2 mocked JWKS fetches; two verifications on one client caused 1. Installed PyJWT defaults to a 300-second per-client cache and 30-second fetch timeout. No real authenticated-hosted JWKS timing was measured. | Reuse a verifier/JWKS client keyed by issuer/JWKS URL/audience, retaining expiry, key rotation and all JWT checks. |
| Transient identity failures encourage repeated sign-in | `AccountBoard.tsx:77` tells the user to sign out/sign in for every identity error, even a network failure. Probe confirms backend failure preserves the Supabase session; there is no automatic OAuth loop. | Provide a verification retry that updates provider state; distinguish transient connectivity from invalid-session errors. |

### What was not duplicated or proven

- One cached SDK client; one subscription per ordinary mount; cleanup works. Same-token INITIAL_SESSION/SIGNED_IN events generated only one identity request in the controlled mount. A changed token triggers one additional verification, which is appropriate. No automatic Google initiation occurs without the user action.
- A callback-to-root document reload is a new lifetime and legitimately recreates the client/subscription; singleton caching does not cross document loads. Development StrictMode's effect replay is distinct from a production mobile OAuth loop. No evidence of multiple application code exchanges was found.
- `verifyBackendIdentity` at AuthProvider line 89 exposes another helper request, but it is called only by tests in this checkout, not startup UI. It must not be counted as an additional normal startup request.
- No evidence establishes overlapping PKCE flows, a missing verifier, cross-tab/browser completion, stale refresh-token rejection, current Google provider misconfiguration, or incorrect hosted callback/recovery allowlists. SDK visibility restoration and localStorage/memory fallback make mobile context/storage relevant hypotheses, requiring browser evidence.
- Source supports no-session sign-in without backend calls. A slow Render/JWKS request affects restored-session verification, not the no-session sign-in gate. The current eager shared JS bundle can affect all routes, but phone download/parse cost is unmeasured.
- `/api/auth/me` verifies JWT and returns safe identity only; it does not query financial tables. useTransactions handles financial failures independently without navigation. The financial 502 was not reproduced or investigated as an auth root cause.

### Exact test and timing results

- Existing focused frontend command from frontend: `vitest run src/__tests__/auth/AuthProvider.test.tsx src/__tests__/pages/AuthCallbackPage.test.tsx src/__tests__/pages/PasswordRecoveryPage.test.tsx src/__tests__/components/AuthPanel.test.tsx src/__tests__/services/supabase.test.ts src/__tests__/services/api.test.ts --reporter=dot`.
- First sandbox attempt could not start Vite's local subprocess (spawn EPERM); no tests ran. Approved unsandboxed attempt ran 45 tests: **39 passed / 6 failed**, duration 54.21s. All six failures were API test assumptions about localhost versus the process/local Vite value `http://127.0.0.1:8000`, not hosted authentication failures.
- Rerun used process-only VITE_API_BASE_URL=`https://your-render-service.onrender.com` (the app's recognized placeholder, allowing localhost fallback), callback=`http://localhost:5175/auth/callback` and recovery=`http://localhost:5175/auth/recovery`, plus `--maxWorkers=1 --no-file-parallelism`: **45 passed, 6 files, 14.69s**, exit 0. Four existing act(...) warnings came from the account-switch test. No .env file or persistent variable was edited; auth/API clients were mocked.
- Temporary frontend probe command: `vitest run .audit/T0104.audit.test.tsx --reporter=verbose --maxWorkers=1 --no-file-parallelism --pool=threads`: **11 passed in 15.26s**, exit 0. Fetch blocked unless explicitly mocked. Initial process-pool probe attempt timed out before its worker started: no tests, one harness error, 60.04s; thread-pool retry resolved the harness issue.
- Synthetic timeline only: mock client factory entry/return at t=0; no-session sign-in ready at t=20 with zero backend calls. Stored-session restore at t=20 starts identity request; INITIAL_SESSION and SIGNED_IN at t=30 add no request; an intentionally delayed identity mock completes at t=270. These values are injected fake-clock timings, not Supabase, browser, Render or production measurements. They establish ordering and counts; deployed/phone startup latency remains unmeasured.
- Separate **real installed SDK, local Node/jsdom** timing probe, with synthetic storage and fetch forbidden: no-session client construction returned at 4.47ms, INITIAL_SESSION at 6.50ms and getSession completed at 6.52ms; stored-session construction returned at 1.43ms, SIGNED_IN at 32.98ms, INITIAL_SESSION at 33.27ms and getSession completed at 33.28ms. Zero fetches in both cases. These are individual local samples, not a benchmark or production timings. They confirm createClient returns before async restoration/events finish. An initial attempt completed the first sample but then used nonexistent auth.destroy for cleanup (exit 1); the corrected run used the installed auth.dispose and passed both cases (exit 0).
- Further installed-SDK probes with synthetic expired sessions and mocked refresh HTTP responses: successful refresh -> exactly one refresh call, TOKEN_REFRESHED then INITIAL_SESSION, session present; rejected refresh -> exactly one refresh call, SIGNED_OUT then INITIAL_SESSION, session absent. Exit 0; no real network calls. These exercise SDK refresh behavior outside React, not backend JWT acceptance.
- Installed-SDK denied-storage probe: global/window localStorage throws; mocked implicit callback user endpoint returns a synthetic user. Callback has session; after client disposal and simulated new root document, session is absent. Exactly one mocked user fetch and zero real network calls; assertions pass, exit 0. Two simulated documents share one Node module realm, so the SDK emitted a multiple-instance counter warning despite disposal of the first client; that harness warning does not demonstrate concurrent production clients.
- Existing isolated backend JWT tests via Python -B/in-memory pytest.main, `backend/tests/test_auth_jwt.py --noconftest -k supabase_jwt_verifier -q -p no:cacheprovider --disable-plugin-autoload --tb=short`: **7 passed, 5 deselected in 1.56s**, exit 0. Network and SQLite were blocked before tests; no app/production fixtures. Separate JWKS-cache probe retained signature/issuer/audience/expiration checks and made zero real network calls.
- `vite build --outDir .audit/T0104-build`: passed; Vite 8.1.4, 76 modules, 1.50s build time. Main JS 475.64 kB / gzip 131.29 kB; CSS 28.26 kB / gzip 6.50 kB. This is a local build, not the verified deployed bundle or startup timing; older 1.2 MB log entries do not describe this build. Temporary output removed.
- `tsc --noEmit --incremental false`: exit 0, no errors. `git diff --check`: passed before this append; final check is reported separately. No application-source diffs were present.

### Public hosted observations (not authenticated browser timings)

- Read-only unauthenticated HTTP probes at **2026-10-21 19:45 IST** from this environment, measuring request start through full small-body receipt with a 12-second client timeout. No bearer/cookies, Supabase credentials, OAuth requests, financial endpoints or account data were used. Timings include network/TLS and cannot isolate server processing or establish cold starts.
- `https://trakoria.pages.dev/`: 403 in 374ms; `/auth/callback` without parameters: 403 in 291ms; `/auth/recovery` without parameters: 403 in 217ms. These tool-client denials do not establish general site availability, a mobile failure, or missing SPA rewrites. Local `_redirects` contains the SPA fallback; its hosted delivery remains unverified.
- `https://trakoria-api.onrender.com/healthz`: first observed 200 in 437ms; immediate repeat 200 in 313ms. The first request was not proven cold.
- `/api/auth/me` without bearer, Origin `https://trakoria.pages.dev`: 401 in 551ms and matching Access-Control-Allow-Origin. This verifies the unauthenticated rejection path, not JWT validation latency.
- OPTIONS `/api/auth/me`, same Origin, requested GET/authorization: 200 in 303ms with matching Access-Control-Allow-Origin. No observed CORS mismatch for this probe; full browser OAuth/authorized requests remain untested.

### Coverage reviewed and remaining manual production checks

- Existing tests cover null/stored session restoration, a mocked restoration error, logout, subscription cleanup, stale backend identity responses, credential/OAuth initiation, callback URL error/restored-session rendering, recovery form separation and API bearer/401 handling.
- Existing success-callback tests do not exchange a real OAuth code. Expired-token coverage is a mocked restoration error, not SDK refresh execution. Temporary probes add same-token events, changed-token refresh events, callback rerenders/remount, restore race, recovery-event loss, logout/login, unavailable backend and pending-helper behavior. Their removal means these remain **missing persistent regression tests**, not permanent coverage added to the suite.
- Still missing persistent coverage: SDK refresh success/failure (exercised in one-off probes only); expired/reused/missing-verifier code processing; visibility/background/foreground and cross-browser completion; StrictMode lifecycle counts; full App routing/guard integration; denied storage (exercised in a one-off probe only); failed/no-navigation OAuth initiation; automatic retry/cancellation and real mobile tests. Add permanent isolated regressions alongside separately approved fixes.
- Manual browser checks: match deployed Cloudflare/Render revisions to the audited source; identify actual auth flow by parameter names only (never values); privately verify frontend callback/recovery build URLs, Supabase Site URL/allowlist and Google provider callback configuration. Confirm start/finish browser context, exact origin/path and regular versus embedded/private browser. Do not change provider settings based on the old error alone.
- On Safari/Chrome mobile and desktop: test no-session load, stored-session reload, Google return, cancel/reuse, background/foreground, logout/login and recovery separately. Record document navigations, auth event names, relative durations and status/counts for auth SDK calls, `/api/auth/me` and later `/api/secure/data`. Check storage availability as booleans without viewing/copying stored credentials. Invalidate no sessions and make no financial writes for timing checks.
- Measure first SDK construction, initialization completion/first auth event, identity start/end and route completion with temporary local DevTools marks; distinguish full document reload from React rerender. Compare idle and already-active backend observations without labeling an unverified request cold. Check actual Render plan/runtime logs for restarts or wakeups before attributing latency to the host.
- Share sanitized status/timing/event summaries only. No tokens, authorization headers, passwords, refresh tokens, email addresses, financial bodies, callback-code values, credential-bearing URLs or unsanitized HAR files should enter the report.
- This audit appends only this log entry in the repository. No fixes, application-source edits, permanent tests, hosted configuration changes, authenticated production requests, database operations, staging, commits, pushes or deployments were performed. Proposed fixes await user approval.

### Relevant file/function inventory

- `frontend/src/main.tsx`: createRoot/StrictMode; `frontend/src/App.tsx`: App, AppRoutes, AuthenticatedShell, handleLogout and the auth/identity/data gates.
- `frontend/src/services/supabase.ts`: getSupabaseBrowserConfig, normalizeSupabaseBrowserConfig and createSupabaseBrowserClient; module-level client cache and test-only reset.
- `frontend/src/auth/AuthProvider.tsx`: authErrorMessage, redirectUrl, recoveryRedirectUrl, urlHasRecoveryMarker; initialization/subscription effect, identity effect, requireClient, verifyBackendIdentity, signUp, signIn, signInWithGoogle, signOut, resetPassword and updatePassword.
- `frontend/src/auth/auth-context.ts`: AuthContextValue/AuthContext, passive shared state contract; `frontend/src/auth/useAuth.ts`: useAuth, context access/guard only, no navigation or extra subscription.
- `frontend/src/pages/AuthCallbackPage.tsx`: callbackErrorFromLocation, defaultRedirectTo, completion effect/render branches; `frontend/src/pages/PasswordRecoveryPage.tsx`: recovery gate, handleSubmit and returnToSignIn.
- `frontend/src/components/auth/AuthPanel.tsx`: readableError, validate, handleSubmit, handleGoogleSignIn and submitting lock; `frontend/src/components/auth/AccountBoard.tsx`: identity error/pending messaging, logout and password handleSubmit.
- `frontend/src/services/api.ts`: resolveApiBaseUrl/API_BASE and fetchAuthenticatedIdentity; fetchSecureDashboardData reviewed only to distinguish the later financial stage. `frontend/src/hooks/useTransactions.ts`: refresh and load effect, missing-token/identity short circuit and independent financial-error state.
- `backend/auth.py`: SupabaseJWTVerifier.__init__/verify, get_supabase_jwt_verifier and get_current_user; `backend/api.py`: healthz, get_authenticated_user, CORS middleware and separate get_secure_dashboard_data; `backend/config.py`: get_supabase_settings and get_cors_origins.
- `frontend/public/_redirects`, `.env.example`, `frontend/vite.config.js`, package manifests/installed SDK versions, and earlier auth/callback/recovery/startup entries in this log were reviewed. No private environment contents or provider consoles were inspected.
- Focused test files: frontend `src/__tests__/auth/AuthProvider.test.tsx`, `pages/AuthCallbackPage.test.tsx`, `pages/PasswordRecoveryPage.test.tsx`, `components/AuthPanel.test.tsx`, `services/supabase.test.ts`, `services/api.test.ts`; backend `tests/test_auth_jwt.py`. Installed-source evidence includes supabase-js `src/lib/constants.ts`, auth-js `GoTrueClient.ts`/storage helpers and PyJWT `jwks_client.py`.

## 2026-10-21 - T-012 Authentication hardening and permanent regression tests

### Authorized scope and before/after behavior

- Implemented the approved T-010.4 findings locally. Production is reported working; this is a review candidate, not a production incident resolution. The initial worktree's T-010.3/T-010.4 documentation, local Supabase configuration and review SQL artifacts were preserved. Only this shared development log was updated for documentation in T-012.
- **Callback completion:** `AuthCallbackPage` now completes once per mount, rejects absent/blank/expired sessions, surfaces SDK initialization failure and unconsumed callback codes, and retains terminal errors despite later session events. It offers an explicit return action. Recovery callbacks complete to `/auth/recovery`, not the dashboard. `useAuthNavigation` tracks reactive pathname/popstate and accepts only `/` or `/auth/recovery`; AppRoutes supplies this navigation under the existing AuthProvider. Successful callbacks no longer reload the document, recreate the SDK client or repeat identity verification merely to reach root.
- **Session ordering:** AuthProvider subscribes once per effect lifetime, awaits supported SDK initialization, and checks revision/event ordering before applying the initial snapshot. Newer initial/live events and explicit sign-in/sign-out actions supersede delayed restoration. Late INITIAL_SESSION emissions cannot undo a live event or restore a rejected callback's older stored session. Async restoration errors reach the UI; cleanup unsubscribes and ignores late results. SDK URL handling remains the only exchange/session-processing owner.
- **Recovery:** ordinary auth events retain the recovery flag. Successful password update, confirmed no-session/sign-out or explicit switch to ordinary credential sign-in/sign-up ends the recovery flow. Failed updates retain it. The recovery success screen remains visible after its terminal update; a separate backend identity outage no longer tells a valid Supabase recovery user to request another link.
- **Identity verification:** `services/identity.ts` bounds fetch and response-body parsing, classifies unavailable versus invalid-session versus caller cancellation, aborts the underlying fetch and removes listeners/timers. Default is **15,000ms**. Optional public build setting `VITE_AUTH_IDENTITY_TIMEOUT_MS` accepts 1,000–60,000ms; invalid/out-of-range values use 15,000ms. No hosted/environment file was edited. `useBackendIdentity` cancels on token change/unmount, suppresses obsolete results and deduplicates concurrent same-token verification. Its result state uses an opaque lifetime marker rather than copying tokens. Retry updates provider state while retaining the Supabase session; there is no automatic retry/redirect/sign-out loop. AccountBoard distinguishes verifying, unavailable and invalid-session states; unauthenticated users still see sign-in without a backend request, and verified users reach the dashboard.
- **JWKS reuse:** `backend/auth.py::_cached_jwt_verifier` uses an LRU capped at eight normalized URL/audience configurations per process. Cache keys contain public verification configuration, not API keys/tokens. Issuer/JWKS URL derive from that URL. Each JWT is still independently checked for signature, RS256/ES256 algorithm, issuer, audience, required expiry and nonempty subject. PyJWKClient retains its 300-second JWKS TTL, synchronization and unknown-key refresh behavior; no per-token identity cache or indefinite per-key cache was introduced.
- **Storage denial:** a real installed-SDK regression with throwing browser storage access completes a synthetic implicit callback using the SDK's own memory fallback, navigates reactively, verifies once and logs out. Restricted access to the legacy ledger_pin cleanup no longer prevents SDK logout. No custom token persistence, token-bearing application navigation, session-persistence/PKCE changes or insecure fallback was added. Synthetic callback fragments appear only in the SDK test fixture. SDK construction options in `services/supabase.ts` are unchanged.
- **Test isolation:** Vitest has explicit synthetic test-only URLs/keys, and its setup rejects unmocked fetch calls. The legacy Supabase integration fixture now requires explicit `TRAKORIA_RUN_LOCAL_SUPABASE_TESTS=1` and an HTTP(S) loopback URL, rejecting hosted targets even when opted in. Both integration modules use this guarded fixture. No production financial data or credentials were used.

### Permanent regression coverage

Seven new frontend modules contain **41 cases**, with one additional recovery-outage case in the existing recovery module:

- `frontend/src/__tests__/auth/AuthLifecycle.test.tsx`: delayed restoration after SIGNED_IN/SIGNED_OUT/TOKEN_REFRESHED/INITIAL_SESSION; rejected restoration; same-token request deduplication; refreshed-token verification; StrictMode/repeated mount/unmount subscription cleanup; sticky recovery, failed/successful update and logout/login; transient/invalid identity status, retry, cancellation and obsolete responses.
- `frontend/src/__tests__/auth/AuthRouteIntegration.test.tsx`: callback-to-root navigation without provider remount; no-session startup without backend calls; transient error/retry with session preserved; invalid-session display; recovery-only navigation and success state after update.
- `frontend/src/__tests__/auth/AuthStorage.test.tsx`: actual Supabase SDK with unavailable browser storage and mocked HTTP; memory-only callback retention, one identity request, no token fragment after completion, and logout despite storage denial.
- `frontend/src/__tests__/auth/useAuthNavigation.test.tsx`: reactive route/history changes, callback parameter removal, popstate cleanup and rejection of external destinations.
- `frontend/src/__tests__/pages/AuthCallbackRegression.test.tsx`: exactly one completion across rerenders/auth events; terminal missing/blank/expired/reused/rejected callbacks; old stored-session rejection, unconsumed code/missing verifier and recovery destination.
- `frontend/src/__tests__/services/identity.test.ts`: configurable bounded deadline; hung fetch/body; abort and already-aborted requests; timer/listener cleanup; retry after timeout; HTTP 401/503 classification and safe network-error messages.
- `frontend/src/__tests__/services/SupabaseRefresh.test.ts`: actual installed SDK refresh success/rejection with exactly one mocked refresh request, and expected TOKEN_REFRESHED/SIGNED_OUT transitions.
- Existing AuthProvider/AuthPanel/callback/recovery mocks now implement initialize; identity assertions include cancellation signals. The existing null-session callback test now requires the correct terminal error. Existing API bearer tests and account-switch tests remain, with proper act wrapping.
- New backend `backend/tests/test_auth_jwks_cache.py` (**11 cases**) exercises real PyJWT paths with synthetic RSA/EC keys and mocked HTTP: reuse across protected requests, normalized/configuration-keyed LRU bound, TTL expiry, rotation, failed lookup, wrong issuer/audience/expiry/subject, invalid signature, ES256 acceptance and HS256 rejection. Claim rejection is tested after a successful verification against the reused cache.
- New `backend/tests/test_local_supabase_safety.py` (**3 cases**) verifies explicit integration opt-in and hosted/spoofed-localhost rejection. Existing JWT/auth route tests still pass.

### Final validation: exact commands and results

Frontend working directory: `C:/Yash Personal/Trakoria/frontend`. No dependency install/upgrade was performed.

```powershell
.\node_modules\.bin\vitest.cmd run src/__tests__/auth/AuthLifecycle.test.tsx src/__tests__/auth/AuthRouteIntegration.test.tsx src/__tests__/auth/AuthStorage.test.tsx src/__tests__/auth/useAuthNavigation.test.tsx src/__tests__/pages/AuthCallbackRegression.test.tsx src/__tests__/pages/PasswordRecoveryPage.test.tsx src/__tests__/services/identity.test.ts src/__tests__/services/SupabaseRefresh.test.ts --reporter=dot --maxWorkers=1 --no-file-parallelism --pool=threads
.\node_modules\.bin\vitest.cmd run --reporter=dot --maxWorkers=1 --no-file-parallelism --pool=threads
.\node_modules\.bin\eslint.cmd .
.\node_modules\.bin\tsc.cmd --noEmit --incremental false
.\node_modules\.bin\vite.cmd build
```

- Focused frontend: exit 0, **47 passed, 0 failed, 0 skipped**, eight files, **13.92s**.
- Final full frontend: exit 0, **109 passed, 0 failed, 0 skipped**, 18 files, **39.42s**. No final React act warnings or unhandled rejections. Vitest prints an informational worker-isolation performance suggestion; isolation was retained.
- ESLint: exit 0, **0 errors / 0 warnings**. TypeScript: exit 0, no diagnostics. A final edit after those checks only split existing test mock properties onto separate lines; no test behavior changed.
- Final local production build: exit 0, Vite 8.1.4, 79 modules, **408ms**; JS **479.38 kB / gzip 132.38 kB**, CSS **28.30 kB / gzip 6.51 kB**. No chunk-size warning. Build output is local and ignored; it was not deployed. Build duration is not a production startup measurement.

Backend/migration working directory: `C:/Yash Personal/Trakoria`. The reviewable QA harness at the path below disables dotenv loading, removes Supabase/database/integration-opt-in variables only inside its process, blocks socket connections before pytest/app imports (except Python's internal Windows socketpair wakeup), and allows SQLite only in memory or synthetic pytest temporary paths. No persistent environment variables or files were changed by the harness. The normal unguarded production-data test path was never used.

```powershell
& backend/.venv/Scripts/python.exe -B 'C:/Users/Vishal/.codex/visualizations/2026/10/21/01a15c79-bfed-7c21-8528-903ce4f701af/T012-isolated-backend-runner.py' backend/tests/test_auth_jwt.py backend/tests/test_auth_jwks_cache.py backend/tests/test_local_supabase_safety.py
& backend/.venv/Scripts/python.exe -B 'C:/Users/Vishal/.codex/visualizations/2026/10/21/01a15c79-bfed-7c21-8528-903ce4f701af/T012-isolated-backend-runner.py' backend/tests
& backend/.venv/Scripts/python.exe -B 'C:/Users/Vishal/.codex/visualizations/2026/10/21/01a15c79-bfed-7c21-8528-903ce4f701af/T012-isolated-backend-runner.py' supabase/tests --confcutdir=supabase/tests
& backend/.venv/Scripts/python.exe -B -c "import pathlib; paths=list(pathlib.Path('backend').rglob('*.py')); paths=[p for p in paths if '.venv' not in p.parts and '__pycache__' not in p.parts]; [compile(p.read_bytes(),str(p),'exec') for p in paths]; print('Python compile checks passed:',len(paths),'files; no bytecode written')"
git diff --check
```

- Harness appends `-q -p no:cacheprovider --disable-plugin-autoload --tb=short -rs` to its supplied pytest arguments.
- Focused backend JWT/auth/safety: exit 0, **26 passed, 0 failed, 0 skipped**, **1.51s**. The full backend run also covers the final added cache assertions.
- Full backend: exit 0, **83 passed, 0 failed, 4 skipped**, **4.05s**. Skips: three local Supabase RLS tests and one local financial-route integration test; no explicit isolated-stack opt-in. Skipped integration tests are not evidence of live PostgreSQL/RLS correctness.
- Supabase offline source tests: exit 0, **26 passed, 0 failed, 0 skipped**, **0.16s**. No SQL or hosted permission changes were executed.
- Python compile checks: exit 0, **23 files** compiled in memory; no bytecode written.
- `git diff --check`: exit 0 before this append; the final post-append result is reported with delivery. Git emits informational LF-to-CRLF notices for the shared log and the pre-existing migration checklist.
- Reviewed complete tracked implementation/test diffs and all new source/test files. A limited added-line/untracked-text scan found **0** private-key, literal JWT, Supabase secret-key or credential-URL pattern matches. This is a limited scan, not a universal secret-detection guarantee. Verified no diff in Supabase browser-client settings, package manifests/lockfile, backend dependencies or migrations.

### Intermediate failures corrected during QA

- Initial new-frontend run: 34 passed / 1 failed plus two unhandled errors. A storage-method-only mock could reuse the installed SDK's cached storage-capability result and therefore modeled a different state. The corrected test denies the browser storage property itself, a supported SDK fallback path, and passes with no unhandled errors.
- Initial new-backend run: 24 passed / 2 failed because rotation tests assumed an immediate unknown-kid fetch. Installed PyJWT has a **30-second unknown-key fetch cooldown** after a successful fetch. Tests now advance its recorded fetch age without sleeping, preserving the actual library safety behavior. Cache expiry and refresh failure are separately tested. A just-rotated unknown key can remain rejected during this existing library cooldown; it fails closed.
- Initial ESLint: three errors and one warning in new code/tests (render-time test capture/time lookup, a DOM type name and lifetime-marker dependency). These were corrected without rule suppression. Intermediate callback-event tests also needed async act to flush identity work; final runs have no such warning.
- Earlier successful checkpoints: 41 existing auth/UI tests; then 36 focused new cases; then full frontend 104 passed before the last five route/blank-token cases. Final counts above supersede these checkpoints.

### Exact T-012 file inventory

Application code:

- `backend/auth.py`
- `frontend/src/App.tsx`
- `frontend/src/auth/AuthProvider.tsx`
- `frontend/src/auth/auth-context.ts`
- `frontend/src/auth/useAuthNavigation.ts` (new)
- `frontend/src/auth/useBackendIdentity.ts` (new)
- `frontend/src/components/auth/AccountBoard.tsx`
- `frontend/src/pages/AuthCallbackPage.tsx`
- `frontend/src/pages/PasswordRecoveryPage.tsx`
- `frontend/src/services/api.ts`
- `frontend/src/services/identity.ts` (new)

Permanent tests/test configuration:

- `backend/tests/test_auth_jwks_cache.py` (new)
- `backend/tests/test_local_supabase_safety.py` (new)
- `backend/tests/test_supabase_rls_integration.py`
- `frontend/src/__tests__/auth/AuthLifecycle.test.tsx` (new)
- `frontend/src/__tests__/auth/AuthProvider.test.tsx`
- `frontend/src/__tests__/auth/AuthRouteIntegration.test.tsx` (new)
- `frontend/src/__tests__/auth/AuthStorage.test.tsx` (new)
- `frontend/src/__tests__/auth/useAuthNavigation.test.tsx` (new)
- `frontend/src/__tests__/components/AuthPanel.test.tsx`
- `frontend/src/__tests__/pages/AuthCallbackPage.test.tsx`
- `frontend/src/__tests__/pages/AuthCallbackRegression.test.tsx` (new)
- `frontend/src/__tests__/pages/PasswordRecoveryPage.test.tsx`
- `frontend/src/__tests__/services/api.test.ts`
- `frontend/src/__tests__/services/identity.test.ts` (new)
- `frontend/src/__tests__/services/SupabaseRefresh.test.ts` (new)
- `frontend/src/test/auth-fixtures.ts` (new)
- `frontend/src/test/setup.ts`
- `frontend/vite.config.js`

Shared progress log: `docs/progress/DEVELOPMENT_LOG.md`. Total: **30 repository files** for T-012; pre-existing T-010.3 files remain separate. The isolated backend runner is a review artifact outside the repository, not application code or a dependency.

### Remaining release checks and boundaries

- No actual desktop/mobile browser, Google provider, real credential login, browser-device storage policy or deployed revision was tested in T-012. The installed SDK runs in jsdom with synthetic identities/mocked HTTP. Local tests do **not** establish that the intermittent production mobile issue is resolved.
- SDK memory fallback preserves the callback-to-root session within the same document; it cannot persist across a manual reload or browser-context change when storage is denied. No insecure custom persistence was added. Such environments may require another sign-in; missing/failed callbacks now have a terminal return action. Verify affected Safari/Chrome/private/in-app browser cases manually before release.
- Manually verify Google success/cancel/reuse, email/password, logout/login, expired-token refresh, recovery, background/foreground, provider retention/navigation counts and transient backend verification retry on the intended deployed revision. Review actual callback/recovery allowlists and current provider configuration only if evidence requires it; settings were not changed here.
- The separate financial `/api/secure/data` 502 remains unresolved. Financial storage, SQLite containment, PostgreSQL permissions and RLS behavior were not modified; no authenticated financial fallback was introduced.
- No staging, commit, push, hosted settings/Render environment changes, production permission changes, database operations, production requests or deployment occurred in T-012. Manual production verification and explicit user approval are required before release.

### P1 race-condition review in auth-p1 (2026-10-21)

This subsection records the checks actually performed in `C:/Yash Personal/Trakoria-worktrees/auth-p1`; it supersedes the earlier T-012 file inventory and validation claims for this worktree. The earlier entry references regression files absent here. Those historical commands/results were not treated as current evidence.

#### Inspection and confirmed findings

- Confirmed branch `codex/t012-auth-p1`, HEAD/base `df0365d4d91a79978d89a62c2a01ac433e51678c`. Initial status: nothing staged, 10 modified tracked files and 3 untracked application files. Existing implementation and documentation edits were preserved.
- Read AuthProvider/context, App lifecycle/routes, callback/recovery/account UI, navigation, backend identity hook/service/API, backend JWT identity verification, useTransactions, existing tests/configuration and this T-012 section before editing. Reported the initial findings and proposed test-first patch before changes.
- None of the three reported P1 promise-completion races reproduced against the current implementation. No application/backend implementation patch was justified or made during this review.
- Auth actions already capture a monotonically increasing revision. New actions and SDK session events invalidate older promise results, errors and recovery transitions. Matching event-before-promise completion can finish normal recovery without replacing the event-owned session. This prevents delayed sign-in/sign-up/password-update snapshots and delayed sign-out promises from undoing a newer session.
- useTransactions already binds refresh results to both an owner lifetime (token plus identity) and request revision, invalidates in layout-effect cleanup, and rejects refreshes from old mutation callbacks. This suppresses stale success/error/loading writes after switch/logout, concurrent refresh reordering and A-to-B-to-A reuse. Backend identity already uses opaque token lifetimes, cancellation and request ownership.
- Confirmed test defects: existing auth mocks omitted SDK initialize(), identity assertions omitted AbortSignal options, and the no-session callback test expected a success/redirect message. These prevented the suite from validating the current implementation. Corrected the tests, including act wrapping for deterministic identity transitions; no assertion/security check was weakened.

#### Files changed by this review

- New `frontend/src/__tests__/auth/AuthActionRaces.test.tsx`: 15 deterministic cases covering obsolete sign-in/sign-up/password-update/sign-out completions, logout, reverse explicit sign-in ordering, token refresh, matching SDK event ordering, stale errors and obsolete backend identity.
- New `frontend/src/__tests__/hooks/useTransactionsRaces.test.tsx`: 8 deterministic cases covering account switch/logout, immediate clearing, A-to-B-to-A, stale failure, same-owner refresh ordering, old mutation refresh and unmount. All payloads are synthetic; deferred promises replace timing sleeps.
- Updated existing `AuthProvider.test.tsx`, `AuthPanel.test.tsx`, `AuthCallbackPage.test.tsx`, `PasswordRecoveryPage.test.tsx` and `services/api.test.ts` for the confirmed mock/assertion defects above.
- Updated only this T-012 section of the development log. No production source, dependency manifest/lockfile, migrations or other documentation sections changed during this review.

#### Commands actually run and results

Frontend cwd: `C:/Yash Personal/Trakoria-worktrees/auth-p1/frontend`. Installed dependencies were copied read-only from the recovery checkout into this worktree (robocopy exit 1 means successful copying), so caches/builds never target the recovery copy. No dependency install/upgrade occurred.

```powershell
.\node_modules\.bin\vitest.cmd run src/__tests__/auth/AuthActionRaces.test.tsx src/__tests__/hooks/useTransactionsRaces.test.tsx --reporter=dot --maxWorkers=1 --no-file-parallelism --pool=threads
.\node_modules\.bin\vitest.cmd run src/__tests__/auth/AuthActionRaces.test.tsx src/__tests__/hooks/useTransactionsRaces.test.tsx --reporter=dot --maxWorkers=1 --no-file-parallelism --pool=forks
.\node_modules\.bin\vitest.cmd run src/__tests__/auth/AuthActionRaces.test.tsx src/__tests__/hooks/useTransactionsRaces.test.tsx src/__tests__/auth/AuthProvider.test.tsx src/__tests__/components/AuthPanel.test.tsx src/__tests__/pages/AuthCallbackPage.test.tsx src/__tests__/pages/PasswordRecoveryPage.test.tsx src/__tests__/services/api.test.ts --reporter=dot --maxWorkers=1 --no-file-parallelism --pool=forks
.\node_modules\.bin\vitest.cmd run --reporter=dot --maxWorkers=1 --no-file-parallelism --pool=forks
.\node_modules\.bin\eslint.cmd src/__tests__/auth/AuthActionRaces.test.tsx src/__tests__/hooks/useTransactionsRaces.test.tsx
.\node_modules\.bin\eslint.cmd .
.\node_modules\.bin\tsc.cmd --noEmit --incremental false
.\node_modules\.bin\vite.cmd build
```

- First focused threads run: exit 1, **0 tests executed**, two worker-start timeout errors, 120.06s. Retried with forks; no test timeout/sleep was added.
- Focused race run with forks: exit 0, **23 passed / 0 failed / 0 skipped**, 2 files, 12.30s.
- Initial full run with forks before compatibility corrections: exit 1, **78 passed / 12 failed / 0 skipped**, one unhandled rejection caused by the missing initialize mock, 47.35s. Root causes are listed above.
- Focused final auth/API/recovery/race run: exit 0, **60 passed / 0 failed / 0 skipped**, 7 files, 17.32s.
- Final full frontend run: exit 0, **90 passed / 0 failed / 0 skipped**, 13 files, 32.55s; no unhandled errors or act warnings.
- Focused lint, full lint (including final test changes), and TypeScript checks (including final test changes): exit 0 each, no diagnostics. Full lint and TypeScript each ran twice, before and after compatibility corrections.
- Local Vite build: exit 0, 79 modules, 1.66s. Only test/documentation changes followed; application source did not change. No deployment occurred.

Backend cwd: `C:/Yash Personal/Trakoria-worktrees/auth-p1`. Runner is a review artifact outside the repository. It disables dotenv loading, removes database/Supabase configuration in-process, blocks network connections except Python's internal Windows socketpair, and permits SQLite only in memory or the worktree's synthetic pytest temp directory. Python used the existing interpreter/dependencies read-only with -B; pytest cache was disabled. No services were started.

```powershell
& 'C:/Yash Personal/Trakoria/backend/.venv/Scripts/python.exe' -B 'C:/Users/Vishal/.codex/visualizations/2026/10/21/01a15f75-5880-73b2-b891-c5ce45a81fe0/T012-race-backend-runner.py' backend/tests/test_auth_jwt.py
& 'C:/Yash Personal/Trakoria/backend/.venv/Scripts/python.exe' -B 'C:/Users/Vishal/.codex/visualizations/2026/10/21/01a15f75-5880-73b2-b891-c5ce45a81fe0/T012-race-backend-runner.py' backend/tests
```

- Runner appends `-q -p no:cacheprovider --tb=short -rs --basetemp=C:/Yash Personal/Trakoria-worktrees/auth-p1/.trakoria/race-review-pytest` and disables plugin autoload.
- Initial focused backend attempts: exit 1 each; first **7 passed / 5 setup errors / 0 skipped** (missing temp parent); second **7 passed / 5 failed / 0 skipped** (runner incorrectly blocked Windows internal socketpair, with 4 cleanup warnings). Corrected the harness/temp parent, without changing backend code.
- Final focused backend auth: exit 0, **12 passed / 0 failed / 0 skipped**, 0.90s.
- Full backend: exit 0, **69 passed / 0 failed / 4 skipped**, 2.04s. Skips: three Supabase RLS tests and one secure financial local integration test, since no isolated Supabase configuration was supplied. These are not evidence of live PostgreSQL/RLS correctness.

#### QA handoff and boundaries

- Ready for independent `auth-qa` review of the existing guards and this test patch. No changes were copied to auth-qa and no messages were sent there. Working changes remain uncommitted in auth-p1.
- Remaining limits: mocked SDK action promises/events and synthetic API data establish provider/hook ordering; they do not prove real browser/provider timing, deployed behavior or live database isolation. Existing session restoration, ordinary sign-in/sign-up, recovery, logout and bearer API tests passed. Hosted Google flows and real token-refresh/browser lifecycle integration were not exercised here; the earlier log's absent installed-SDK tests are not claimed as run.
- A later SDK auth event is accepted as authoritative. These promise-ordering regressions do not claim to identify or suppress a genuinely later external SDK event by attributing it to an earlier action; changing SDK event semantics without evidence would exceed this minimal patch.
- Original recovery checkout, QA/grants/performance worktrees were not modified. No commits, staging, push, deployment, Docker/Supabase/PostgreSQL startup, hosted requests or real financial data were used. The runner and dependency copy only read installed tooling from the recovery checkout.
- Final Git verification: `git diff --check` exit 0, no whitespace errors (informational log LF/CRLF notice only). Final status: 15 modified tracked files, 5 untracked files, nothing staged; this review changed 5 existing test files, added 2 test files and appended this T-012 subsection. The other application changes predated the review. Branch and HEAD remain unchanged.

## 2026-12-19 - Workstream preservation, test baseline and integration candidate

### Preservation (no working files, indexes or existing branches changed)
- Local, unpushed snapshot branches built via a temporary index, parented on `df0365d`: `snapshot/2026-12-19/{main,auth-p1,auth-qa,grants-audit,auth-review}`. All 149 changed files hash-verified against their checkouts; `auth-review` also fetched into the main repository. Ignored evidence (`.trakoria`, QA logs) is not included and remains covered only by the 2026-10-28 backup, which is still not restore-verified.

### Fresh baseline (outbound network denied by a test-run socket/DNS guard; 0 attempts blocked)
- Auth review checkout: backend 83 passed / 4 skipped; supabase 20 passed; frontend 178 passed / 2 failed; lint and TypeScript exit 0.
- Main checkout: backend 222 passed / 4 skipped (includes 139 accounting); supabase 26 passed; frontend 125 passed / 2 failed; lint and TypeScript exit 0.
- Grants audit: supabase 120 passed + 33 subtests (transport-guard remediation included, also passes without the external guard); backend 79 passed / 4 skipped.
- The 4 skips everywhere are the opt-in local Supabase integration tests (not run; no stack started).
- TEST-001: the 2 frontend failures were `DashboardPage.test.tsx` fixtures dated October 2026 while the page defaults to the current month; a time-dependent test defect, not a product regression.

### Integration candidate: branch `integration/2026-12` (worktree `Trakoria-worktrees/integration`, local only)
- Commits: auth T-012 from the review candidate; grants/RLS audit + remediation (its stricter local-Supabase safety bundle supersedes the T-012 versions of the safety and RLS integration tests, by decision); accounting foundation unchanged; 2026-10-22 handover evidence; section-wise development-log merge; TEST-001 test-only clock pin.
- Verified that no test case was dropped: P1 test variants are superseded by renamed/stricter review versions; P1 race suites are kept as `*.implementation.test.tsx`; main's earlier race-test drafts contain no unique cases.
- Results on the candidate: backend 229 passed / 4 skipped; supabase 120 passed + 33 subtests; frontend 180 passed / 0 failed (23 files); lint, TypeScript, Vite build (79 modules) and `git diff --check` exit 0.

### Not verified / remaining
- No PostgreSQL/pgTAP, two-user RLS, hosted grants, real browser/mobile/OAuth, deployed revision, `/api/secure/data` 502 or latency measurement.
- Known open defects carried forward to step 5: budget spend ignores budget dates, UI caps usage at 100%, money transported as floats, `todayISO()` uses UTC, `budgets.py` inherits Emax/Emin/traps from the caller's Decimal context, shortcut labels without handlers.
- Not release-approved. Nothing pushed, merged into `main` or deployed.

## 2026-12-19 - Step 5: accounting correctness (integration candidate)

### Decisions (approved by the project owner, 2026-12-19)
- Budget periods are calendar-aligned to the viewed month: monthly = that month; weekly = the Monday-Sunday week of the reference day (today if it is in the viewed month, else the month's last day); yearly = the calendar year; custom = its whole start..end window. Every window is clipped to the budget's own dates; a budget whose dates miss the period is inactive and counts nothing.
- "Left to spend" covers budgeted categories only: active monthly budgets minus their spend. Spend in categories without a monthly budget is shown separately as "spent outside budgets". Weekly/yearly/custom budgets appear on the Budgets screen only.
- Money is exact end to end: the API sends and accepts canonical decimal strings, the backend computes with `Decimal` in a fully explicit context, the browser does arithmetic in integer paise, and inputs follow the accounting rules (greater than 0, at most 2 decimals, at most 999999999.99, no exponent/NaN/Infinity).
- Figures are computed on the server per viewed month: the app sends `month` (YYYY-MM) and the user's local `today`; switching months reloads quietly. Without both parameters the server uses its own date; one alone or invalid values return 422.

### Changes
- Backend: `accounting/money.exact_context` (all Decimal settings explicit, Inexact/Rounded trap); `accounting/budgets.py` no longer inherits caller Emax/Emin/traps; new `accounting/budget_periods.py`; `schemas.Money` validates exact amounts; secure dashboard/budgets/export/backup take the month context; budget items carry `active`, `period_start`, `period_end`, `spent`, `remaining`; the dashboard config carries a month `summary`.
- Frontend: `utils/money.ts` (paise parsing, formatting, input validation); local-date `todayISO()` (was UTC: wrong before 05:30 IST); 1-based `YYYY-MM` month keys with a dynamic year range; viewed month lifted to the app shell and passed to the data hook as an optional third argument (owner/revision guards unchanged, stale-month responses discarded); over-budget shown as "Over by" with the real percentage (bars capped at full width and turned red); inactive budgets labelled; counting window shown.
- Bug found while adding validation: `"NaN"`/`"Infinity"` amounts caused a 500 and `"1e3"` was accepted. Both now return 422 before any upstream call.

### Results (outbound network denied by the test-run guard; 0 attempts blocked)
- Backend 275 passed / 4 skipped (opt-in local Supabase, not run); supabase 120 passed + 33 subtests; frontend 251 passed / 0 failed (27 files); lint, TypeScript, Vite build (79 modules) and `git diff --check` exit 0.
- The T-012 race suites passed unchanged; the hook still calls the API with the token alone when no period is given.

### Known limitations / not verified
- Overlapping monthly budgets in one category are flagged (`overlapping_budget_ids`, UI warning) but not deduplicated, so their totals can double-count.
- Very old clients that send float JSON numbers are still accepted (validated exactly via their shortest representation).
- No real browser, hosted API, PostgreSQL or deployed revision exercised. Not release-approved; nothing pushed, merged into `main` or deployed.

## 2026-12-19 - Step 6, Track A: local latency measurement

- Approved scope: isolated local Supabase (project `trakoria-latency-a2`, ports 57000-57006; db/auth/rest/gateway only; migrations 001/002), synthetic users and data, loopback-only launcher using the 2026-10-21 diagnostic instrumentation against this branch at `576a870`. No hosted contact; network guard reported 0 blocked attempts. Evidence: `Trakoria-diagnostics/secure-data-latency-20261219-a2` (README, results JSON, launcher).
- `GET /api/secure/data` warm p50/p95 (client-observed, local): 50 rows 44.8/64.8 ms; 1,000 rows 66.5/103.4 ms; 10,000 rows 109.2/132.6 ms. Auth with cached keys under 1.1 ms; transform including step-5 budget evaluation under 10 ms p95; response encoding under 18 ms p95. The two sequential PostgREST reads dominate.
- DATA-001 (new, CURRENTLY VERIFIED locally): PostgREST `max_rows = 1000` silently truncates the transaction read. With 10,000 transactions the dashboard returned 1,000. Dashboard figures, budget spend, CSV export and JSON backup all use this read, so data beyond the newest 1,000 transactions is silently omitted. Hosted max-rows setting not checked. Not fixed.
- PROPOSED leads for hosted latency (not measured): each PostgREST call opens a new connection (no shared session), so production pays a fresh TLS handshake per call; the two calls run sequentially; Render instance sleep/wake.
- Not covered: hosted latency, Render, TLS, the production 502 (Track B, owner-run). Stack stopped; volume kept; synthetic users deleted; local keys not retained.

## 2026-12-19 - DATA-001 fixed: complete paged reads

- Change: `list_transactions` and `list_budgets` read through `_read_all`, which uses keyset pagination ordered by (date desc, id desc), requests an exact count on the first page, and stops at the count or an empty page. A server row cap below the 1,000-row page size still returns every row. Repeated ids, rows missing the sort value or id, and more than 1,000,000 rows fail as the existing generic storage 502 with the sanitized log reason `pagination_error` rather than returning partial data. Dashboard, budget spend, CSV export and JSON backup all benefit because they share these reads.
- Tests: 16 new tests against an in-memory PostgREST stand-in that applies max_rows, ordering, the keyset filter and counts (0 to 10,000 rows, cap 400 and 1000, missing count header, malformed/repeated pages, runaway bound, dashboard/export/backup with 2,500 rows and exact totals). All 16 fail against the previous single-request reads. The existing API test mock now returns a Content-Range header like PostgREST.
- Local stack re-check (same Track A scope; evidence `latency-20261219T140439.json`): 10,000 seeded transactions now return 10,000 rows (was 1,000). Cost at 10,000 rows: warm p50/p95 about 1.02/1.17 s and a 1.5 MB response (10 sequential page reads about 375 ms, transform about 180 ms, encoding about 270 ms). At 50 and 1,000 rows the read is still a single request.
- Results: backend 291 passed / 4 skipped (opt-in local Supabase, not run); supabase 120 passed + 33 subtests; frontend 251 passed; lint, TypeScript, Vite build and `git diff --check` exit 0; network guard 0 blocked attempts.
- PROPOSED follow-up (PERF, not started): the dashboard downloads every transaction on each load; correctness now costs linear time. Loading only the viewed month (plus the window yearly/custom budgets need) and computing budget spend in the database would keep the dashboard fast; export/backup would keep the complete read.
- Hosted max-rows setting still not checked; nothing pushed, merged into `main` or deployed.

## 2026-12-19 - Step 6, Track B: production observation (owner-captured HAR)

- Source: owner's browser HAR of `trakoria.pages.dev` after Google sign-in, 2026-12-19 08:47:58 UTC, plus a screenshot of the stuck "Checking account access..." state. Parsed locally for method, host, path, status, timings, sizes and infrastructure headers only; no headers, tokens or financial contents were printed or stored. Production runs `main` (`df0365d`; amounts still floats in the response). No production request was made with the owner's credentials; the password shared in chat was not used.
- CURRENTLY VERIFIED (HAR): the CORS preflight `OPTIONS /api/auth/me` waited 15.1 s for the server, then `GET /api/auth/me` took 2.2 s: about 17.3 s before account access resolves, consistent with the Render instance waking from sleep. The following `GET /api/secure/data` took 3.35 s of server time on the now-awake instance for a tiny account (27 transactions, 5 budgets, 4.8 KB). The same work takes about 45 ms on the local stack, so the time is outside the application code.
- CURRENTLY VERIFIED (script check): Render's Cloudflare edge answers non-browser clients (curl) on `/healthz` with a bot-check page (HTTP 429 "Just a moment..."), so external health probes or uptime pings from scripts will not reach the app. Not bypassed.
- Not reproduced: the historical 502 (all captured calls returned 200).
- PROPOSED causes, to confirm: (1) Render free-tier sleep/wake for the 15 s first-load stall; (2) the backend and Supabase in different regions, with every PostgREST call opening a new TCP+TLS connection and the two reads running sequentially, for the 3.35 s warm dashboard; (3) the 502 as the app's 10 s storage timeout being hit when (1) and (2) coincide. Needed: Render plan and region, Supabase project region, and Render logs around a 502.
- Email/password sign-in failure reported by the owner: the HAR contains no Supabase auth requests, so the cause is UNKNOWN. A Google-created account has no password until one is set; the actual `auth/v1/token` error code is needed.
- Update (second owner HAR, 09:00 UTC): email/password sign-in succeeded (Supabase `auth/v1/token?grant_type=password` 200), then `/api/auth/me` 0.32 s and `/api/secure/data` 1.6 s on an awake instance. The reported failure is the password-recovery page ("Recovery link is missing, expired, or already used"), which the deployed page shows whenever there is no session from a recovery link (`session && isPasswordRecovery`); the Supabase error in the redirect fragment (for example `otp_expired`) is needed to tell an expired/reused/superseded link from a bug. Infrastructure: Render Free, Singapore (owner-confirmed). Supabase Free, project ref `suxgcpyyhjavgprnlfxj` (public; appears in the frontend); the database address 2406:da1c::/32 is likely AWS ap-southeast-2 (Sydney), PROPOSED until confirmed in the Supabase dashboard. Every dashboard load therefore crosses Singapore-Sydney twice, each on a new TLS connection.

## 2026-12-19 - dev branch established; Option A (connection reuse, parallel reads)

- Branch: with owner approval, local branch `dev` was created at `e8c6b07` (from `integration/2026-12`, which stays frozen as an archive) and checked out in worktree `Trakoria-worktrees/integration`. A before/after comparison showed only the new ref and that worktree's HEAD changed; every worktree's status, including ignored files, was identical. Nothing pushed.
- Change: all PostgREST calls go through one keep-alive `requests.Session` (`_send`). Credentials remain per request, cookies are refused, redirects are not followed and 3xx now fails as a storage error. `dashboard_data` and `budget_payload` run the transaction and budget reads concurrently via `_in_parallel` (small process-wide pool, caller context copied, first failure re-raised after both finish).
- Tests: 6 new tests against a real loopback HTTP/1.1 server and concurrency probes (one connection for 5 sequential calls; per-request credentials; server cookies never returned; redirect not followed and logged as status=302; both reads in flight at once; failure raised after both finish; order and context kept). The reuse, redirect and concurrency tests fail against the previous behaviour. The scripted API tests now run reads in order via a fixture.
- Local measurement (isolated stack, Track A scope; a loopback delay proxy adds 95 ms per round trip between backend and PostgREST only; TLS not emulated, so the old mode's real cost is understated): dashboard warm p50 old 420 ms -> new 120 ms at 50 rows, 469 -> 160 ms at 1,000 rows; TCP connections 86 -> 2; per-call time about 205 -> 108 ms. Evidence: `latency-20261219T151313.json` (old), `latency-20261219T151321.json` (new).
- Results: backend 297 passed / 4 skipped (opt-in local Supabase, not run); concurrency and pagination tests repeated 3 times, all passed; supabase 120 passed + 33 subtests; frontend 251 passed; lint, TypeScript, Vite build and `git diff --check` exit 0; network guard 0 blocked attempts.
- Not verified: production effect (requires deployment, separate approval). Render free-tier sleep (about 15 s first load) is unaffected by this change.

## 2026-12-19 - BUG-001: two-user data isolation verified locally

- Owner-approved probe (`Trakoria-diagnostics/rls-isolation-20261219/probe.py`), run on the isolated local stack (`trakoria-latency-a2`, migrations 001/002) with two synthetic users, deleted afterwards. Network guard: 0 blocked attempts. Output holds statuses and error codes only.
- Result: 42 PASS / 0 FAIL (`results/isolation-20261219T184318.json`). Reads: B sees 0 of A's rows; anonymous gets 401/42501. Cross-user update/delete: 0 rows affected for transactions/budgets, 403/42501 for categories, with A's rows re-read unchanged. Inserts with A as owner, A's category or for A's account: rejected (400/P0001 ownership trigger, 403/42501). Re-owning or re-categorizing B's own row toward A: rejected. Internal functions: 403/401, and `handle_new_auth_user` is not exposed (404). Real API: B's dashboard/export/backup contain only B's data; B gets 404 for A's rows; no or tampered token gives 401. Owner controls (A and B changing their own rows) succeed, so the passes are not blanket denials.
- The first run reported 2 FAIL from the probe itself (a JSON-number amount compared as text); the writes had affected 0 rows. Fixed to exact Decimal comparison; reruns passed.
- Not covered: hosted grants/policies (BUG-002, needs dashboard access per BUG-007), storage buckets, concurrency races. Tracker BUG-001 set to VERIFIED (local).

## 2026-12-19 - BUG-002 hosted security audit; BUG-007 resolved; BUG-006 narrowed

- Owner regained Supabase dashboard access (BUG-007). The read-only, single-SELECT audit `supabase/review/hosted_security_audit.sql` (validated locally 16/16 and against a deliberately broken, rolled-back config that it flagged) was pasted by the owner and run in the owner's signed-in SQL editor for project `suxgcpyyhjavgprnlfxj`, branch main, role postgres. No other SQL was run and no setting was changed.
- Hosted result: 15 PASS + 1 INFO of 16, identical to the local baseline. Postgres 17. Migration history shows `001:initial_schema, 002:foundation_hardening` (closing the earlier question of whether 002 was applied). RLS on all 3 financial tables; anon has no table or column rights; authenticated rights exactly as required; 9 policies, all `authenticated` with `user_id = auth.uid()`; 5 internal functions deny EXECUTE to anon/authenticated/authenticator/service_role; function security settings and the 3 ownership/signup triggers present; no other public table, view or function reachable by anon. BUG-002 VERIFIED.
- BUG-006 (read-only dashboard check): Site URL `https://trakoria.pages.dev`; redirect allowlist contains `/auth/recovery`, `/auth/callback`, `/**` and `http://localhost:5175/**`; email templates are Supabase defaults (no custom SMTP). Hosted configuration is not the cause. PROPOSED cause: production still runs AUTH-04 (recovery mode recomputed per auth event and lost once the URL marker is cleared), fixed on dev by T-012. Retest after release.

## 2026-12-19 - BUG-004: waking-server handling for identity verification

- Cause (owner HAR): `/api/auth/me` preflight waited 15.1 s and the GET 2.2 s while Render Free woke up. Found during the fix: T-012's 15 s identity timeout (AUTH-05) would turn every such cold start into "Account verification timed out" once released; production only survives today because it still runs the pre-T-012 code.
- Change: `IdentityRequestError` carries a `reason` (`timeout`, `response`, `network`, `cancelled`); `isIdentityTimeout` identifies timeouts. `useBackendIdentity` retries timeouts only, up to 3 times 1 s apart (about 60 s of waiting in total), staying in `verifying`, bound to the token lifetime; token change, unmount and the next attempt clear any pending retry; manual retry resets the budget. `identityWaking` turns on after 4 s of verifying or during retries, and AccountBoard then shows a "Waking up the server…" notice explaining the free-plan wait. Server errors, network failures and invalid sessions keep their previous behaviour.
- Tests: 12 new (retry then verify with no failure shown, slow notice timing, budget exhaustion, manual retry budget, no retry for 5xx/network/invalid session, no stale retry after account switch, unmount cancels, timeout classification, notice rendering). With retries disabled, 3 fail. Results: backend 297 passed / 4 skipped; supabase 120 + 33 subtests; frontend 263 passed (twice); lint, TypeScript, build exit 0; network guard 0 blocked.
- Not verified: production behaviour (needs release).

## 2026-12-19 - Small fixes batch (BUG-010 to BUG-015, BUG-021)

- BUG-010 (`5874570`, lint follow-up `6814421`): Escape closes the Add, Edit and Delete dialogs via `useEscapeToClose`; an Escape already handled inside (open dropdown) is ignored. 4 tests; 3 fail with the hooks removed.
- BUG-011 (`f4785bf`): amount input over 64 raw / 32 trimmed characters is rejected before regex or Decimal work in `parse_human`, `parse_canonical`, the API `Money` validator and frontend `parseMoneyInput`. Tests include API 422s and a timing bound; they fail with the cap removed.
- BUG-012 (`ada7720`): shared `require_identifier` (string, nonblank, no surrounding whitespace, at most 128 characters) used by both accounting modules; 5 cases fail with the old check.
- BUG-013 to BUG-015 (`34b7eba`): tests pinning correct but untested behaviour: non-ASCII digits and separators rejected for money and dates; income-only months; immutability and untouched inputs.
- BUG-021 (`65cf5c2`): `resolveRoute` plus a not-found page for unknown paths (the HTTP status remains 200 under Cloudflare's SPA fallback).
- Lint was not re-run immediately after BUG-010; the full-suite run caught a react-hooks/refs error, fixed in `6814421`.
- Results: backend 343 passed / 4 skipped; supabase 120 + 33 subtests; frontend 290 passed (twice); lint, TypeScript, Vite build (82 modules) and `git diff --check` exit 0; network guard 0 blocked. Nothing pushed or deployed.

## 2026-12-19 - Step 7: release candidate 2026-12-RC1 prepared

- Candidate `dev` at `03e5b96` (33 commits over `main` `df0365d`, fast-forward). No migrations, dependency or required environment changes; hosted database already has 001/002. Mixed old/new UI and API versions were checked for compatibility (works both ways; only cosmetic grouping is lost briefly).
- QA on a clean `git archive` of the candidate: backend 343 passed / 4 skipped; supabase 120 + 33 subtests; frontend 290 passed; lint, TypeScript, production build exit 0; no keys in the bundle. Local stack on the candidate: isolation probe 42/42; timing at 95 ms emulated RTT 117/167/476 ms for 50/1,000/2,500 rows (all rows returned). Network guard 0 blocked.
- Release notes, deploy steps, post-deploy checks and rollback: `docs/release/2026-12-RC1.md`. Verdict GO (conditional: owner confirms Cloudflare/Render branch settings and the recovery-URL variable, and is available for post-deploy checks). Nothing pushed, no PR opened, nothing deployed.

## 2026-12-19 - Release 2026-12-RC1 deployed (owner merged PR #1)

- Owner opened PR #1 (`dev` → `main`) and merged it with a merge commit: `main` = `2790ae8` (parents `df0365d`, `6d162d1`), tree identical to `dev` `6d162d1`.
- Public deploy checks (CURRENTLY VERIFIED, about 13:59 UTC): Cloudflare serves a new bundle containing the waking-server notice and the not-found page; its baked-in settings are recovery redirect `https://trakoria.pages.dev/auth/recovery`, callback `https://trakoria.pages.dev/auth/callback`, API `https://trakoria-api.onrender.com`, Supabase project `suxgcpyyhjavgprnlfxj` (the only localhost reference is a supabase-js default). Render's OpenAPI shows the new backend: `month`/`today` on `/api/secure/data`, `/budgets` and `/export`, and amounts typed number-or-string.
- Signed-in post-deploy checks (release notes section "Post-deploy verification") are pending with the owner. Local `main` checkout is 35 commits behind `origin/main` and was not updated.
- Post-deploy checks: owner reported all checks done and passing (sign-in both ways, dashboard and months, add/edit/delete with exact amounts and Escape, budgets, export, refresh, not-found page, password reset, phone). Details were not shared, so the tracker labels these "owner-reported". Production `/api/secure/data` timing not yet captured. Tracker updated: BUG-004/006/010/017/018/021/022 VERIFIED (owner-reported); BUG-005/008 RELEASED; BUG-003 still watching.

## 2026-12-19 - Housekeeping and T-013 read-only audit started

- `dev` aligned with `main`: merged `origin/main` (`2790ae8`) into `dev` (merge commit, no file changes beyond two post-release doc commits). Local `main` checkout fast-forwarded `df0365d` → `2790ae8` (clean; ignored files untouched). Nothing pushed.
- Roadmap recorded in `docs/ROADMAP.md` (T-013 to T-017; T-018 AI assistant parked by the owner).
- T-013 read-only checks (`docs/release/T-013-production-verification.md`): release identity re-verified; public routes, health and unauthenticated API behaviour as expected (401s, legacy 401). New findings: BUG-023 (no CSP or frame protection), BUG-024 (assets not cached long-term), BUG-025 (`/docs` and `/openapi.json` public). Interim recommendation PASS WITH LIMITATIONS; signed-in evidence, deploy records, production timing and cold start pending owner sign-ins and an approved test account.

## 2026-12-19 - T-013 signed-in production checks (test account)

- The owner signed the approved test account in to the browser pane; Claude never handled its password. Results in `docs/release/T-013-production-verification.md` (S1 to S15). Sign-in to dashboard about 5 s (Supabase token 1.95 s, `/me` 1.22 s, first data 1.71 s); warm dashboard p50 719 ms (262 to 962), refresh 291 ms, versus 1.6 to 3.35 s before release. Escape, invalid-amount refusal, add/edit/delete of a test transaction (exact `-₹123.45` / `-₹124.50`), month-scoped and inactive budget display, test budget add/delete with mid-month clipping, not-found page, 375 px layout without overflow, and no console or API errors all PASS. All test records were removed (account back to 3 budgets, ₹0 spent).
- New: BUG-026 (mutations reset the dashboard to Overview via the full-screen loader), BUG-027 (budget delete without confirmation). Tracker: BUG-005, 010, 018, 021 VERIFIED (production). Pending: Cloudflare/Render deploy records (pane not signed in), cold-start timing, 502 observation. Recommendation PASS WITH LIMITATIONS.

## 2026-12-19 - T-013 follow-up fixes on dev (BUG-009, BUG-023 to BUG-027)

- BUG-026 (`1addcf6`): mutations reload quietly, so the dashboard no longer remounts on Overview after a save or delete. BUG-027 (`6c55181`): budget delete asks for confirmation and shows failures. BUG-023/024 (`1b4f289`): Cloudflare `_headers` with frame protection, hardening headers, a Report-Only CSP (enforce after a clean production check) and one-year caching of hashed assets. BUG-025 (`d1e2c91`): API docs off unless `TRAKORIA_EXPOSE_API_DOCS=1`; `/healthz` reports the Render commit as `revision`.
- BUG-009 (`85383ec`, `81644fd`, `9caf512`): month-scoped reads with lean, month-chunked parallel reads for budget windows outside the month; the Data screen's exports now come from the server (they previously contained only the loaded month). Equivalence test: 36 cases against full-history evaluation. Local stack, 95 ms RTT: 50/1,000/10,000 rows 237/247/313 ms (RC1 117/167/about 1,020 ms; the first, sequential version of this change measured 219/246/1,488 ms and was reworked); responses 2.4/10/82 kB (RC1 9.6/155/1,530 kB). Accounts with a yearly, custom or month-crossing weekly budget pay one extra round trip; monthly-only accounts keep a single round. Isolation probe on this code: 42/42.
- Results: backend 400 passed / 4 skipped; supabase 120 + 33 subtests; frontend 308 passed (twice); lint, TypeScript, build (with `_headers`) and `git diff --check` exit 0; network guard 0 blocked. Nothing pushed or deployed.

## 2026-12-19 - BUG-019: legacy SQLite, PIN and Telegram code removed

- `325836b`: removed the five SQLite routes (contained with 403 since T-010), `verify_pin`, the `config.json` loader, `backend/{bot,db,parser,export}.py`, `backend/config.json`, the frontend PIN client functions and the unused `AiInsights` component; `.env.example`, README tree and STARTUP's `APP_PIN` note updated. The bot had no Telegram dependency in `requirements.txt`, so it could not run in production. No data files are tracked or were touched.
- Tests: the 7 containment tests are replaced by 22 checks (routes 404/405 with or without a PIN, modules gone, secure routes still 401 without a token); the SQLite-fallback test now asserts a fail-closed 502. Results: backend 414 passed / 4 skipped; supabase 120 + 33 subtests; frontend 303 passed; lint, TypeScript, build exit 0; network guard 0 blocked.
- Owner follow-ups (not done here): confirm no Render background worker runs `bot.py`; optionally delete the unused `APP_PIN`, `BOT_TOKEN`, `CHAT_ID` environment variables on Render.

## 2026-12-19 - Release candidate 2026-12-RC2 prepared

- Candidate `dev` at `6330df0` (16 commits over `main` `2790ae8`): BUG-009, BUG-019, BUG-023 to BUG-027. No migrations or dependency changes; new deploy file `frontend/public/_headers`; legacy env vars no longer read. Mixed old/new versions checked compatible in both directions.
- QA on a clean `git archive`: backend 414 passed / 4 skipped; supabase 120 + 33 subtests; frontend 303 passed; lint, TypeScript, production build (with `_headers`, no keys) exit 0. Local stack on the candidate: isolation 42/42; timing at 95 ms RTT 228/236/299 ms for 50/1,000/10,000 rows. Network guard 0 blocked.
- Release document `docs/release/2026-12-RC2.md`: verdict GO (conditional: owner confirms no Render worker runs `bot.py`, and is available for post-deploy checks). Nothing pushed or deployed.

## 2026-12-24 - T-013 Phase 1: reliability (BUG-032 to BUG-035)

Approved scope: safe read retries, preserved data, correct session errors, duplicate protection and regression tests. On `dev` over `44d421a`, uncommitted. No migration, dependency, hosting or production change.

**Design changes**
- `frontend/src/services/http.ts` (new) is the single place that turns a response or network error into a meaning: expired session (401 only), refused, conflict or unavailable. Every request has a 45 s limit. Host error pages carry no CORS headers, so a 429 or 502 often reaches the browser as a plain connection failure; both count as unavailable.
- `frontend/src/services/retry.ts` (new) repeats reads only: steps of 1, 2, 4, 8 and 15 s with jitter between half and all of each step, within 90 s including requests. The identity check, dashboard and exports share it. This replaces the timeout-only retry of BUG-004; the identity time limit default moved from 15 s to 45 s because giving up early causes extra wake-up requests.
- Transaction create accepts an optional client UUID (v4). The primary key decides, also for simultaneous requests. On a repeated id the API reads the row back under RLS: identical details succeed, anything else is 409. Clients that send no id behave as before.
- A confirmed save returns after at most 3 s even if its reload is slow, so nobody re-enters a saved record while the form still says "Saving...".
- Signing-key and auth-configuration failures return 503. Malformed, expired, wrongly signed and unknown-key tokens stay 401. Unique-constraint conflicts return 409 instead of 502.

**Changed test expectations (intended):** `IdentityWake.test.tsx` (connection failures and 429/502/503/504 are now retried), `identity.test.ts` (default limit), `api.test.ts` (requests carry an abort signal), and the key-rotation outage test in `test_auth_jwks_cache.py` (provider failure instead of invalid token; access is still denied).

**Evidence**
- `python -m pytest backend/tests`: 443 passed, 4 skipped (opt-in local Supabase). `python -m pytest supabase/tests`: 120 passed, 33 subtests.
- `npx vitest run` (two shards): 370 passed. ESLint, TypeScript, Vite build and `git diff --check`: exit 0.
- Regression proof in a scratch copy: 13 separate removals of a fix each made tests fail (backend 4, frontend 9); unmodified controls passed.

**Not run:** any test against a real database, a real sleeping host, a real browser or production. Duplicate protection was tested against a synthetic store that enforces unique ids.

**Release note:** the interface promises that saving again is safe, which needs the new API. Both deploy from `main`; the API should be live first or at the same time. Rollback is a code revert with no data change, API and interface together.

## 2026-12-24 - T-013 Phase 1.1: reliability corrections (BUG-033 to BUG-035)

Approved scope: two findings from the Phase 1 self-review, the BUG-033 documentation, regression tests, and an isolated local database test. On `dev` over `e07fbd9`, uncommitted. No migration, dependency, hosting or production change.

**Finding A: a genuine second purchase could be dropped.** The id of an unconfirmed save was reused with no end. The hook now records whether a later load showed the entry and whether the user closed its form; when both are true, the next entry gets a new id. When only the form was closed, the id is kept, and if the server already had the entry the user is told that nothing was added and the next save adds it. `POST /api/secure/transactions` returns `created`; a reply without it counts as created. Closing the form after an unconfirmed save clears the amount and note, so a saved entry is not offered again; a plain refusal keeps them.

**Finding B: a lapsed token was called an expired session.** The API already distinguishes "Token has expired." from other 401s. The client now treats only that detail as a renewal in progress, because Supabase's library keeps the session through temporary failures and signs out by itself when a renewal is rejected. Any other or unreadable 401 is still a rejection. The same lapsed token is not retried; the renewed token reloads the data.

**Isolated database test**
- `STARTUP.md` forbids local Supabase, Docker and PostgreSQL containers for normal development. The owner approved an isolated exception for this test. The smallest option was used: the installed PostgreSQL 18.7 programs create a separate temporary server on a random loopback port, apply migrations 001 and 002 unchanged, use synthetic data and delete everything. The installed PostgreSQL service was not used. No `.env` value or credential is read. `STARTUP.md` was not changed.
- Command (PowerShell, opt-in): `$env:TRAKORIA_RUN_LOCAL_POSTGRES_TESTS='1'; $env:TRAKORIA_PG_BIN='C:\Program Files\PostgreSQL\18\bin'; & 'C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe' -m pytest -q -p no:cacheprovider backend/tests/test_transaction_idempotency_postgres.py`
- Result: 8 passed in 20 s; no throwaway process remained.
- Limits: the hosted project was recorded as PostgreSQL 17. The Supabase roles and `auth` schema are minimal stand-ins, and PostgREST is replaced by equivalent SQL under the same role and user claim.

**Evidence**
- `python -m pytest -q -p no:cacheprovider backend/tests`: 443 passed, 12 skipped (4 need local Supabase, 8 are the opt-in test above). `supabase/tests`: 120 passed, 33 subtests.
- `npx vitest run` (two shards): 385 passed. An earlier run with seven heavy jobs at once had ten 5-second test time-outs; the shards pass when run one after the other. ESLint, TypeScript, Vite build and `git diff --check`: exit 0.
- Regression proof in a scratch copy: 5 frontend removals and 2 backend removals (against the real PostgreSQL server) each made tests fail; the frontend control passed.

**Not run:** PostgREST or a full local Supabase, the hosted database, a real sleeping host, a real browser, production.

## 2026-12-25 - BUG-036: save failures after the form is closed

Found in the Phase 1.1 audit. On `dev` over `a38e0e0`, uncommitted. Frontend only; no API, database, dependency or hosting change.

- **Cause:** Phase 1.1 ignores an answer that arrives after its form was closed, so it cannot change what is typed next. That also discarded the failure.
- **Fix:** `DashboardPage.tsx` passes such a failure to the page. `EntryFailureNotice.tsx` (new) shows it until dismissed. The text names the amount, category and note, and separates "was not saved" from "couldn't confirm". A failure while the form is open is still shown once, in the form.
- **Hosted database:** the owner ran the read-only query for the `transactions` primary key; it returned `PRIMARY KEY (id)`. This closes that release check for BUG-034.
- **Evidence:** `npx vitest run` in two shards, one after the other: 389 passed (137 + 252). One export test timed out at 5 s while other checks were running and passed when its shard was rerun alone. Backend 443 passed, 12 skipped (opt-in local databases); database contracts 120 passed. ESLint, TypeScript, Vite build and `git diff --check`: exit 0. With the committed `DashboardPage.tsx` 3 of the 4 new cases fail; the fourth guards the open-form behaviour.
- **Not run:** a real browser, a real slow connection, production.

## 2026-12-25 - Signed-in test of Phase 1 and 1.1

Owner-approved. Committed code (`cd2ed12`) ran on this computer (site on port 5175, API on 8000) against the hosted Supabase project with the owner's test account; the owner signed in. A wrapper outside the repository could fake a lost reply, 502, 429, a refusal or a lapsed token. Only the public project address and publishable key were used.

- **PASS:** normal save; two identical purchases kept; lost reply then saving again (one record, "Already saved"); lost reply, form closed, genuine second purchase (two records); 8 simultaneous saves with one id (one created); changed details (409); refused save after closing the form (message stays, nothing stored).
- **PASS:** 502 while switching month (no false zeros, "Loading this month", figures kept for the loaded month, recovered by itself); 429 during page load ("Waking up the server", then recovered); lapsed token ("being renewed", figures kept).
- **Clean-up:** 6 entries labelled "P1 test" were created and deleted through the app. The account's 14 December records matched their fingerprint from before the test.
- **Not covered:** the deployed site and API, a real sleeping host, Google sign-in, a real phone.

## 2026-12-25 - BUG-028, 029, 031 and the rest of BUG-033

On `dev` over `cd2ed12`, uncommitted. No migration, dependency, hosting or production change.

- **BUG-028:** `MoreScreens.tsx` (new) lists Insights and Data under More below the sidebar width.
- **BUG-029:** three unreachable components and one test of them removed.
- **BUG-033, identity change:** `useBackendIdentity` receives the Supabase user id. If the API verified the same user before, that identity stays in use while a new token is checked. The API still checks the token on every request. Sign-out, a different user or a rejected token clears it. `useTransactions` keeps data only for the same verified user and reloads quietly; a write that finishes after a renewal reloads with the new token.
- **BUG-031:** tests only, on the throwaway PostgreSQL server. The draft backfill was not promoted and nothing was run on the hosted project.
- **Evidence:** frontend 397 passed (152 + 245, shards one after the other); backend 443 passed, 14 skipped (4 need local Supabase, 10 are the opt-in PostgreSQL tests); those 10 passed on the throwaway server; database contracts 120 passed. ESLint, TypeScript, Vite build and `git diff --check`: exit 0. In a scratch copy, 7 separate removals of a fix or safeguard each made tests fail. A first attempt left two identity safeguards untested; one was a duplicate and was removed, the other got a test that inspects every render.

## 2026-12-25 - Frontend improvements requested before mobile (BUG-037 to BUG-039)

On `dev`, uncommitted. No migration, dependency, API, hosting or production change.

- **Insights:** spending against the same days of the previous month, average per day, income kept, budgets at risk, spending by category and by day, the five largest expenses, and short factual notes. `utils/insights.ts` holds the calculations as pure functions on exact paise. The previous month is read once through the existing dashboard endpoint (`usePreviousMonth`); if that fails, only the comparison is missing. Entries dated later in the month are left out of the average and the comparison.
- **Settings:** working sections (`pages/dashboard/SettingsScreen.tsx`). Display format is a React context (`utils/moneyFormat.ts`) stored in `localStorage` under `trakoria_display`; it contains no account or financial data.
- **Look:** icons in the sidebar and bottom bar, previous and next month buttons, one card style including Budgets, dark native controls, one visible focus style, reduced-motion support, two figures per row on phones. Same colours and font as before.
- **Structure:** Insights and Settings moved out of `DashboardPage.tsx`.
- **Checked signed in** (local site and API, owner's test account, viewing only): every screen at 1280 px and 375 px, no sideways scrolling. Category totals equalled the month's spending.
- **Evidence:** frontend 424 passed (165 + 259, shards one after the other); backend 443 passed, 15 skipped; opt-in PostgreSQL tests 11 passed; database contracts 120 passed. ESLint, TypeScript, Vite build and `git diff --check`: exit 0. Removing five safeguards one at a time in a scratch copy made tests fail each time; one of them first went unnoticed and got its own test. A new test in `TokenRenewal.test.tsx` waited only 1 s for the first full render and failed when run beside other files; its limit is now 4 s.
- **Known limits:** the previous month costs one extra request when Insights opens. The build is 507 kB (142 kB compressed). The sign-in and account screens keep their older style.

## 2026-12-25 - Users' own categories (charter D7)

Approved by the owner. On `dev` over `d1bfb88`, uncommitted. Includes migration 004, **not applied to the hosted project**. No dependency or hosting change.

- **Database (`004_user_categories.sql`):** column-level INSERT and UPDATE for `authenticated`, two owner policies, a guard trigger (50 own categories, defaults keep their names) and a name rule. A per-user lock keeps the limit exact under simultaneous requests. 003 stays reserved for the unused backfill draft. The hosted audit, the local pgTAP file and the grant contract tests describe the new rights.
- **API (`backend/postgres/categories.py`):** list, add, rename and hide. The owner comes from the token. Adding a name that exists returns it, and shows it again if hidden, so repeating a request is safe. If the migration is missing, the list is served read-only instead of failing.
- **Frontend:** `useCategories` holds the verified user's list; every form uses it through one context, with the defaults as fallback. "+ New" in the add form; a Categories section in Settings. A hidden category stays available when editing an entry or budget that uses it. Long forms now scroll inside the screen.
- **Checked in a browser** with the real app and API on a throwaway PostgreSQL server and one synthetic user: add while entering an expense, budget on it, duplicate name refused, rename shown on old entries and budgets, hide, add again, the 50 limit, 375 px width.
- **Evidence:** frontend 441 passed (172 + 269, shards one after the other); backend 472 passed, 38 skipped; opt-in PostgreSQL tests 34 passed; database contracts 121 passed, 36 subtests. ESLint, TypeScript, Vite build and `git diff --check`: exit 0. Removing seven safeguards one at a time in a scratch copy made tests fail each time. The first full run had two failures: a safety contract that still demanded that every category write be refused (now: only additions to the own account are allowed), and a 5 s time-out in `TokenRenewal.test.tsx` under load (limit now 15 s).
- **Not run:** PostgREST and the hosted project with 004; `test_supabase_rls_integration.py` was updated for the new rights but needs a local Supabase.
- **Known limits:** the JSON backup lists the categories that entries and budgets use, not unused ones. Text in CSV exports, such as notes and category names, is not protected against spreadsheet formulas; this was already true for notes.

## 2026-12-25 - Migration 004 applied; signed-in category check; RC5 prepared

- The owner applied migration 004 to the hosted project, recorded it, and ran the audit: 15 PASS, C10 INFO as expected.
- **Signed-in check** (local site and API at `33184a9`, hosted Supabase, owner's test account), reversible actions only. PASS: list is editable with 14 categories; hiding a default; adding its name again shows it instead of duplicating it; blank name 422; renaming a default 422; no delete route (405). Directly against Supabase with the user's own token: adding for another user, changing the default flag and deleting were all refused (42501). The list ended as it began: 14 categories, none hidden.
- **Not run:** adding a brand-new category on the hosted project, because it could not be removed afterwards.
- Release notes: `docs/release/2026-12-RC5.md`. Nothing released.

## 2026-12-25 - RC5 released by the owner; handover for mobile work

- The owner merged `dev` into `main` (`19a51b5`; same files as `e2d2661`).
- **Checked from outside, PASS:** the live site serves the new build with its security headers; both API services report `19a51b5`; requests without a token get 401, an invalid token gets 401, API docs are off (404); the API accepts the live site's address for the category routes.
- **BLOCKED:** signed-in checks on the live site, because the test browser was signed out. The owner checks email and Google sign-in, a phone, and a first visit after 15 idle minutes.
- Mobile work continues in a new chat: `docs/progress/handovers/2026-12-25-mobile/HANDOVER.md`.

## 2026-12-25 - T-014 step 1: installable app (and BUG-040)

Approved by the owner: icon A, Android, a plain offline screen, name "Trakoria". The owner started T-014 although T-013 is still on hold. On `dev` over `001e9f3`, uncommitted. No dependency, migration or hosting change.

- **Install:** `manifest.webmanifest`, PNG icons for both Android shapes, an Apple icon, theme colour, and safe-area space for full-screen use. The old purple browser-tab icon is replaced.
- **Offline:** `public/sw.js` only answers page loads that fail, with a page held in the worker itself. It uses no browser cache, so it cannot store figures and cannot serve an old release. A notice appears when the connection drops while the app is open.
- **Updates:** when the app is shown again, at most every 5 minutes, it compares its built files with the published page and offers "Update". It never reloads by itself.
- **BUG-040:** API answers are marked `no-store` by the API and requested that way by the site. The Supabase session stays in browser storage as before.
- **Evidence:** frontend 454 passed (180 + 274, one after the other); backend 477 passed, 38 skipped; database contracts 121 passed. ESLint, TypeScript, Vite build and `git diff --check`: exit 0. Removing the `no-store` rules made 5 backend and 4 frontend tests fail.
- **Checked in desktop Chrome** (temporary profile, 375 px, production headers, local build): no installability or manifest errors; offline page and "Try again"; offline notice; update notice without a reload; no caches; no sideways scrolling.
- **Not run:** a real Android phone, both sign-ins from the installed app, signed-in screens with this build, Cloudflare's own headers for the new files, iPhone.
- **Note:** the desktop app's built-in browser refuses service workers; use Chrome for these checks.

## 2026-12-25 - T-014 step 1 released; Android phone check

- The owner merged `dev` into `main` (pull request 8, `2f9b227`).
- **Owner's Android phone, PASS (owner-reported):** installing the app and looking through it; the offline message in aeroplane mode.
- **Checked from outside, PASS:** the live site serves the new build, service worker and manifest with the right types and `no-cache`; the API reports `2f9b227`, sends `no-store`, and refuses a request without a token (401).
- **Not confirmed:** both sign-ins and entry changes inside the installed app.
- Summary of the day: `docs/progress/2026-12-25-daily-progress.md`.

## 2026-12-25 - T-014 step 2, milestone 1: API host trial

Approved by the owner. On `dev` over `ccb6387`, uncommitted. Local only, generated data; no deployment, account, database, DNS or production change. The current backend was not changed.

- **Cloudflare Workers Free with the current Python code: rejected.** It runs behind a small adapter and answers correctly, but a normal dashboard needs 11 to 20 ms of processing against a limit of 10 ms.
- **Recommended:** a TypeScript API on Supabase Edge Functions Free (limit 2 s; 1 to 4 ms measured locally in Deno). The same code also runs on Cloudflare Workers as the fallback.
- **Built:** `trials/edge-api/`, read-only sign-in check and dashboard, with `check.py`.
- **Evidence:** 373 comparisons with the current API, 0 unexpected differences, 2 known (BUG-042). Five deliberate mistakes were each detected. TypeScript strict check: PASS.
- **Not run:** any real deployment, wake-up time, real network or database. Frontend and backend test suites were not rerun because their code did not change.
- **Found:** BUG-041 and BUG-042 in the current API. Not fixed yet.
- Details and milestones: `docs/T-014-STEP-2-API-HOST-TRIAL.md`.

## 2026-12-25 - Private beta, milestone 1

The owner paused the hosting migration and asked for a beta with 5 to 10 testers. On `dev` over `d93cbcc`, uncommitted. No migration, dependency, hosting, DNS or production data change. The live project was only asked for its public sign-in settings.

- **Assessment, blockers and plan:** `docs/beta/BETA_READINESS.md`. Tester guide and feedback form are beside it.
- **Help & feedback** (`HelpScreen.tsx`, `FeedbackForm.tsx`, `utils/feedback.ts`): short explanations, privacy facts, and a report the tester shares or copies. It adds version, screen size and browser, shows everything first, and sends nothing by itself. `VITE_FEEDBACK_EMAIL` (optional, public) adds an email button. The version is the commit Cloudflare Pages builds.
- **Privacy facts before sign-in** (`PrivacyFacts.tsx`).
- **Fixed:** BUG-041, BUG-043, BUG-044, BUG-045. The Transactions screen no longer promises an import that does not exist, and exports are no longer called a full backup.
- **Backup tool** (`scripts/backup_database.py`, `docs/BACKUP_AND_RESTORE.md`): copies accounts and financial data, then proves the copy by restoring it into a temporary local server.
- **Isolation between users:** `test_user_isolation_postgres.py` covers transactions and budgets on a real local PostgreSQL server.
- **Evidence:** frontend 469 passed (181 + 288, one after the other); backend 485 passed, 49 skipped; opt-in PostgreSQL tests 45 passed; database contracts 121 passed. ESLint, TypeScript and Vite build: exit 0. The new tests for BUG-041 and BUG-043 to BUG-045 fail without their fixes. Walkthrough in Chrome at 375 px with a synthetic new user: no sideways scrolling, no page errors.
- **During testing,** a safety copy failed and two deliberate breaks stayed in the working files for a few minutes. They were reversed, the diff was read, and all frontend checks were repeated afterwards.
- **Not run:** the backup against the hosted project, a new tester's Google sign-in, an iPhone, sharing from a real phone, email delivery.
- **Open for milestone 2:** BUG-046 to BUG-049.

## 2026-12-25 - Private beta, milestone 2: easier first day

On `dev` over `a8dc6b9`, uncommitted. Frontend only. No dependency, API, database or hosting change.

- **First steps** (`FirstSteps.tsx`): add an entry, set a budget. Shown on Overview while the account has no budget; can be hidden (`trakoria_first_steps_hidden` in browser storage, no personal data).
- **BUG-046 to BUG-049:** the date filter that did nothing is gone and "Last 7 days" ends today; one delete per tap; Edit and Delete are 44 px high; fields use 16 px text on touch screens.
- **Words:** "Opening your account...", "Signing you in", and "Cancel" without "Esc" on phones. The delete dialog says it cannot be undone.
- **Evidence:** frontend 476 passed (187 + 289, one after the other). ESLint, TypeScript, Vite build and `git diff --check`: exit 0. Backend unchanged since its last full run (485 passed). With the fixes removed, the matching tests failed.
- **Walkthrough** in Chrome at 375 px with touch, a synthetic new user and an amount near one crore: no sideways scrolling, no small buttons or fields, no page errors. It showed two flaws of this change, a wrapped month picker and uneven spacing; both were fixed and checked again.
- **Not run:** a real phone, an iPhone, the live site.
- Release notes: `docs/release/2026-12-RC6.md`. Nothing released.

## 2026-12-25 - First backup of the hosted database

- **PASS (owner-run):** `scripts/backup_database.py` copied the five tables from the hosted project over the session pooler and restored them in full into a temporary local server. The file is outside the repository.
- **Not done:** a second copy away from this computer, and a restore into a hosted project.

## 2026-12-28 - TTU-001 phase 1: support form (switched off)

Requested by the owner after beta feedback. On `dev` over `351ebe4`, uncommitted. No dependency, API, database, hosting or production setting change. Setup, privacy and limits: `docs/SUPPORT_FORM.md`.

- **Files:** new `SupportForm.tsx`, `services/support.ts`, `utils/support.ts` and two test files. Changed `HelpScreen.tsx`, `DashboardPage.tsx` (passes the account email for the "use my account email" button), `_headers` (one address in `connect-src`), its test, and `.env.example`.
- **Design:** the browser sends to Web3Forms, because its free plan refuses servers. Setting: `VITE_WEB3FORMS_ACCESS_KEY`, public by design. Without it the form is not offered and the earlier share or copy form stays.
- **Behaviour:** success only for status 200 with `success: true`. One request per tap and per minute. After a failure the text stays, with email and copy as other ways. The console gets the result and status only.
- **Evidence:** frontend 514 passed (216 + 298, one after the other). ESLint, TypeScript and two Vite builds: exit 0. The build without a key contains no key; neither build contains server secrets. Backend not rerun: unchanged.
- **Browser:** the production build with its real security headers in Chrome at 375 and 1280 px, every outside request answered by a mock: sent, double tap, repeat within a minute, refusal, no connection. The payload held no session, email or financial data. No sideways scrolling and no blocked requests.
- **During testing** a message read "couldn't confirm that your request was sent", which could be misread as sent; it was reworded.
- **Not run:** any request to Web3Forms, email delivery, retention setting, a real phone.
- **Open:** whether Web3Forms accepts `trakoria.pages.dev`; privacy text naming Web3Forms before activation.

## 2026-12-28 - TTU-001 phase 1: one approved delivery test

- The owner created a Web3Forms key and approved one test request with made-up text. It was sent once from `https://trakoria.pages.dev` in a temporary Chrome window, with the site's content policy bypassed in that window only. The live site and its settings were not changed.
- **PASS:** the browser's preflight and the request got 200; Web3Forms answered `success: true`. Its free plan accepts this address today.
- **PASS (owner-confirmed):** the email arrived in the support inbox.
- **Not confirmed:** the retention setting.
- The form stays off until the privacy text names Web3Forms and Gmail. The key is not in the repository.

## 2026-12-28 - TTU-001 phase 1: privacy disclosure and final checks

On `dev` over `351ebe4`, uncommitted, together with the support form above. No request was sent to Web3Forms in this step.

- **Retention:** the owner set 7 days in Web3Forms and read it back. It is one constant, `SUPPORT_RETENTION`.
- **Disclosure:** two points added to `PrivacyFacts.tsx`, shown in Help & feedback and before sign-in, whether the form is on or off. The form's own "What is sent" text gives the same period. It says deletion can take a few days longer, as Web3Forms states.
- **Review, no defect found:** form off without a valid key; key not in the files or the Git history; destination `trakoria.support@gmail.com`; success only on a confirmed answer; no financial, account or session data in the request; share or copy form unchanged.
- **Evidence:** `npx vitest run --shard=1/2` and `--shard=2/2`: 516 passed (216 + 300). ESLint, TypeScript, two Vite builds and `git diff --check`: exit 0. The build without a key contains none.
- **Browser, mock provider, real security headers:** form on at 375 and 1280 px, form off at 375 px, and the text before sign-in: PASS. No sideways scrolling. With the form off, no request to Web3Forms.
- **Not run:** backend tests (unchanged), a real phone, the form on the live site.
- **Left to the owner:** commit, merge, check the live privacy text, then set `VITE_WEB3FORMS_ACCESS_KEY` in Cloudflare and send one test.

## 2026-12-28 - TTU-001 phase 2: budget clarity

Requested by the owner after beta feedback: creating budgets, how they work, and "on pace" were unclear. On `dev` over `9e1a48c`, uncommitted. Frontend only. No dependency, API, database, hosting or production change.

- **Creating:** the empty state says what a budget is and why to have one. The form asks for category, amount and period, each with a short hint. Dates are filled in and stay behind "Change dates", except for a custom budget and when editing. A sentence built from the typed values says what the budget will do. A saved budget is confirmed.
- **Budgets screen:** budgets come first, the form after them, with "+ New budget" at the top. Each card shows amount, spent, left, percentage, time passed, pace and one explanation from the user's figures. "What do on pace and over pace mean?" opens a short guide. Edit now moves to the form; on a phone it used to fill a form that was off screen.
- **Overview:** the same explanation under "Left to spend", and "Projected spend" says over or under. Help & feedback explains pace.
- **Pace rule, unchanged:** projected = spent / share of days passed, counting today. Over budget: spent is above the budget. Over pace: projected is above the budget. Otherwise on pace. It moved from `DashboardPage.tsx` to `utils/budgetPace.ts`; a test compares it with the old formula for every day of a month.
- **Gap found:** pace existed only for all monthly budgets together. Each budget now uses the same rule: monthly over the whole calendar month, as on Overview; weekly, yearly and custom over the dates the API counted.
- **Labels:** a finished period says "Within budget" instead of "On pace". A future one says "Not started" (BUG-050).
- **Files:** new `components/budgets/` (`BudgetCard`, `BudgetForm`, `PaceBadge`, `PaceGuide`), `utils/budgetPace.ts` and two test files. Changed `BudgetManager.tsx`, `DashboardPage.tsx`, `HelpScreen.tsx`, `utils/date.ts` and three test files.
- **Evidence:** `npx vitest run --shard=1/2 --maxWorkers=3` and `--shard=2/2 --maxWorkers=3`, side by side: 551 passed (245 + 306). Backend budget, money and month tests: 206 passed; no backend file changed. ESLint, TypeScript, Vite build and `git diff --check`: exit 0. Three older assertions changed because dates now read "1 Oct 2026".
- **Browser, synthetic data in memory, no API:** add, edit, delete, past and future month at 375 px; the Budgets screen at 1280 px. No sideways scrolling, no page errors, controls at least 40 px high.
- **Not run:** the signed-in app with the real API, a real phone, an iPhone, a screen reader.
- **Known limits:** one large early payment, such as rent, shows "Over pace". On the first days of a period small amounts do too. A monthly budget that starts or ends mid-month is still measured against the whole month. A custom budget without an end date (older data) shows no pace.

## 2026-12-28 - TTU-001 phase 3: privacy, data transparency and trust

Requested by the owner. On `dev` over `b0f4f3f`, uncommitted. Frontend and documents only. No dependency, API, database, sign-in, hosting or production change; the live services were only read.

- **Documents:** Privacy Policy with the provider list, DPDP Notice, Terms of Use, Security Overview. Text is data in `frontend/src/legal/`; `LegalPage.tsx` shows it at `/legal/...`, without an account and without contacting Supabase or the API.
- **Where:** new "Your data & privacy" in Settings with the facts, the four documents, support and export; also in Help & feedback and on the sign-in page.
- **Consent:** nothing new is required or recorded. A proposal with separate acceptance, acknowledgement and optional consent is in `docs/PRIVACY_AND_DATA_FLOWS.md`.
- **Data flows, law, sources, unverified points and open decisions:** same file. Verified: the database is in AWS Sydney; no Telegram, analytics or advertising in the live code; Web3Forms is active on the live site and may pass a sender's IP and email address to two spam services.
- **Corrected:** the app told users to ask "the person who invited you" to delete an account; it now gives the support address. `SUPPORT_FORM.md` still said the form was off.
- **Evidence:** `npx vitest run --shard=1/2 --maxWorkers=3` and `--shard=2/2 --maxWorkers=3`: 563 passed (246 + 317). ESLint, TypeScript and Vite build: exit 0. After a later wording change in the provider list, the policy, support and settings tests and the build were run again. One older test now reads the first of two lists. New tests check links, provider list against the content policy, forbidden claims and open decisions.
- **Browser, synthetic data:** all four documents at 375 px, one at 1280 px, sign-in at 375 px, Settings at 375 and 1280 px. No sideways scrolling; links at least 44 px high. All outside links open.
- **Not run:** backend tests (unchanged), the signed-in app with the real API, a real phone, a screen reader, legal review.
- **Before release:** decide the open points; the documents show them as "To be confirmed".

## 2026-12-28 - TTU-001 phase 3: policies open inside the app, Help as a menu

Requested by the owner after trying phase 3: everything sat on one Help page, and each policy opened a new tab. On `dev`, uncommitted. Frontend only; the wording of the policies' sections did not change, apart from the "In short" section, which became the key points.

- **Compared:** Wise (help as a menu of topics), YNAB and Lunch Money (key points before the policy text), Monarch (promise cards, details below). Layout ideas only; no text or design was copied.
- **Help & feedback:** a menu with support, how it works, privacy and keeping a copy, then the policies. One topic is shown at a time. A half-written request is kept while looking something up.
- **Policies:** open in place from Help, Settings and sign-in. The phone's Back button closes them and returns to the same spot (`hooks/useViewStack.ts`); the address does not change. `/legal/...` still works for sharing. Only outside websites open a new tab, marked with an arrow.
- **Reading:** key points, a list of sections, and providers that unfold.
- **Evidence:** `npx vitest run --shard=1/2 --maxWorkers=3` and `--shard=2/2 --maxWorkers=3`: 567 passed (246 + 321). ESLint, TypeScript, Vite build and `git diff --check`: exit 0. Browser, synthetic data: Help, Privacy Policy, a topic and sign-in at 375 px; Help and Security Overview at 1400 px. No sideways scrolling.
- **Not run:** a real phone, the signed-in app with the real API, a screen reader.

## 2026-12-29 - TTU-001 phase 3 finalised for v3.1.1

Requested by the owner. On `dev` over `b0f4f3f`, uncommitted, not released. No API, database, hosting, dependency or provider change.

- **Operator:** Yash Bhandare, an individual, in all four documents and the privacy facts. One constant, `frontend/src/legal/operator.ts`.
- **No open placeholders.** Undecided points now state today's practice, such as "no fixed period". Decisions: `docs/release/v3.1.1-RELEASE-CHECKLIST.md`.
- **18+:** in the Privacy Policy, DPDP Notice and Terms; a box on the "Sign up" tab for email and Google. Not stored. Limits: `docs/PRIVACY_AND_DATA_FLOWS.md`.
- **Beta wording removed** from the policies, Help, sign-in and feedback subject. Real limits stay: interruptions, lost data, no automatic backups, no independent review, no end-to-end encryption.
- **Corrected:** the Security Overview promised an independent review "before a public release". Nobody has arranged one, so it is now listed as not available.
- **Version:** `v3.1.1` from `frontend/package.json` replaces the commit id or "local". Support requests add the build.
- **Law:** commencement and rules 1 to 10 and 12 to 16 read in the official Gazette files. No change to the dates.
- **Evidence:** frontend 571 passed (248 + 323, two parallel parts, `--maxWorkers=3`); backend 485 passed, 49 skipped (opt-in databases). TypeScript, ESLint, Vite build, `git diff --check`: exit 0. All four documents at 375, 768 and 1280 px: no sideways scrolling, no placeholder. Sign-up at 375 px, Budgets and Help with synthetic data. Outside links answer; Web3Forms refuses scripts (403) and opened in a browser on 2026-12-28.
- **Not run:** a real sign-up, the signed-in app with the real API, a real phone, a screen reader, legal review.

## 2026-12-29 - Overview: figures audited, cash flow separated from budgets

Requested by the owner: "On pace" and money "left to spend" beside a negative cash flow looked like an error. On `dev` over `27f646d`, uncommitted. No database, hosting or dependency change.

- **Formulas:** total expenses = every expense dated in the month. Net cash flow = income - total expenses. Budget remaining = active monthly budgets - spending they cover. Projection = budgeted spending up to today / share of days passed + budgeted entries dated later. Pace compares that projection with the budgets. Income plays no part in budgets or pace.
- **The owner's example is correct.** Remaining, outside, cash flow and projection all follow from these formulas; the projection covers budgets only, which the screen did not say.
- **Defects fixed:** BUG-051 (spending outside budgets with two budgets for one category), BUG-052 (entries dated later inflated projection and pace).
- **Screen:** two cards, "Net cash flow" and "Budget remaining", instead of one card and four tiles. A sentence says why both can be true (`utils/cashFlow.ts`). New names: Total expenses, Budget remaining, Projected budget spending, Within or Over budget pace.
- **Projection:** none in the first 3 days of a period of 28 days or more ("Too early to tell"), on the last day, or in a past or future month.
- **Evidence:** frontend 598 passed (269 + 329, two parallel parts, `--maxWorkers=3`); backend 486 passed, 49 skipped (opt-in databases). TypeScript, ESLint, Vite build: exit 0. Browser with synthetic data: no sideways scrolling at 320, 375, 768, 1280 and 1900 px.
- **Not run:** the signed-in app with the real API, a real phone, a screen reader.
- **Limits:** a large early payment still raises the projection. Budget remaining is a total, so one overspent budget can be hidden by others; the list below the cards shows it. Yearly, weekly and custom budgets are not in this card, so their spending counts as outside.
- **Release:** BUG-051 needs the API; the rest is the site. Either order works.

## 2026-12-29 - Phase 5: light and dark, a preview without an account, What's new

Requested by the owner for v3.1.1. On `dev` over `0721fc3`, uncommitted, not released. Frontend and documents only: no API, database, sign-in rule, hosting or dependency change.

- **Light and dark:** Settings > Appearance offers System (default), Light and Dark. Colours are names in `src/index.css` with one value per theme; components no longer hold colour values. Dark keeps its exact old values. `utils/theme.ts` keeps the choice in `trakoria_theme` on the device, follows the device and other tabs, and works without storage. `public/theme.js` sets the theme before the first paint; it is a file because the content policy forbids inline scripts.
- **Preview:** `/preview`, linked from sign-in as "Explore Trakoria". It is `DashboardPage` with an in-memory store (`src/preview/`), outside `AuthProvider`. Changes work and are gone after a reload. A banner on every screen says the data is a sample and leads to `/signup` or sign-in. No Data, account, categories or support form there.
- **What's new:** `/whats-new`, in Help and beside the version on the sign-in page. Entries live in `src/releases/releases.json`; a test ties the newest to `package.json`. v3.1.1 shows no date until one is set (release checklist). A small mark shows after an update, no pop-up.
- **Privacy Policy:** the list of what is kept on the device now names the two new keys.
- **Evidence:** frontend 798 passed (three parallel parts, `--maxWorkers=2`). One earlier run under heavier load had one failure, a 5 s time-out in a new preview test; the test was split in two. TypeScript, ESLint, Vite build, `git diff --check`: exit 0. The preview's budget figures matched the backend rules in 400 random cases (one-off check, not kept).
- **Browser, synthetic data, local mock API and the real content policy:** sign-in, sign-up, preview, What's new, a legal page, not-found and the signed-in app at 375 px; preview and the signed-in app at 1280 px. Text contrast at least 4.5 (3 for large text) on the preview and signed-in screens, both themes. No sideways scrolling. Preview sent no API or sign-in request, also with a signed-in session. Adding, changing and deleting an entry, and adding and deleting a budget, worked signed in.
- **Not run:** backend tests (unchanged), the signed-in app with the real API, a real phone, a screen reader, the live site.
- **Limits:** people whose device is set to light will see light after the release. The offline page follows the device, not the saved choice; the Android start screen stays dark. The preview repeats the budget rules of `backend/accounting/budget_periods.py` in `previewBudgets.ts`: change both together. The mark for a new version starts with the release after v3.1.1, because nothing was stored before.

## 2026-12-29 - Simpler sign-in page, narrower What's new

Requested by the owner after seeing Phase 5: the sign-in page held too much. On `dev` over `0721fc3`, uncommitted, together with Phase 5. Frontend and documents only. How sign-in works did not change.

- **Sign-in page:** the card holds only the form: name, tagline, Sign In / Sign Up, fields, "Forgot password?" under the password, the button, Google. Below the card: "Want to explore first? Explore Trakoria", the four policies, version and What's new.
- **Removed from the page:** the preview card and "How your data is stored". The same facts are in the Privacy Policy, the Security Overview and Help.
- **Password rules** appear only on Sign Up, and strength only once something is typed. "Forgot password?" appears only on Sign In. The recovery form has no tabs.
- **Kept:** the 18+ box for email and Google, the 18+ line beside Google on Sign In, and the request to read the policies, without suggesting that signing in accepts them.
- **Defect fixed:** BUG-053, an error that followed the user from one form to another.
- **Size:** card 424 px wide (was 384). Sign In card 634 px high at 1280 px (was 1,024), and the page fits a 900 px high window without scrolling. The password recovery page has the same width.
- **What's new:** 768 px wide (was 1,024), smaller side padding on phones, an arrow on the way back. From sign-in it says "Back to sign in". The "Not released yet" label was removed at the owner's request; v3.1.1 shows no date until one is set. One line about the sign-in page was added to it.
- **Evidence:** frontend 801 passed (three parallel parts, `--maxWorkers=2`). TypeScript, ESLint, Vite build, `git diff --check`: exit 0. New tests cover the rules above and BUG-053.
- **Browser, headless Chrome with an empty profile, local mock API, synthetic data:** sign-in, sign-up and What's new at 320, 375, 430, 768, 1280 and 1920 px: no sideways scrolling, nothing cut off, controls at least 42 px high. Wrong password, sign-up with and without the age box, show password, recovery, start of Google sign-in, all four policies, What's new, preview, Back and refresh worked.
- **Not run:** a real account or a real Google sign-in, a real phone, a screen reader, backend tests (unchanged).
- **Limits:** on a 375 x 812 screen, Sign In scrolls 23 px and Sign Up 157 px, only for the links under the card.

## 2026-12-29 - Corrections after the QA audit: budgets counted once, projections, 18+

Requested by the owner after `docs/qa/PRE_RELEASE_QA_v3.1.1.md`: QA-01 to QA-04 only. On `dev` over `4bfbfa8`, uncommitted, not released. No database, hosting, dependency or credential change.

- **QA-01 (BUG-054):** combined spending added up the budgets' own totals. Now it is total expenses minus expenses outside budgets, so each expense counts once. Limits still add up, as decided on 2026-12-19. Rejected: only the strictest or only the highest limit, because both change the budget model.
- **QA-02 (BUG-055):** the browser saw later entries only for the month on screen. The API now sends `spent_after_today` for each budget's whole period.
- **QA-03 (BUG-056):** pace uses the budget's own dates. The text and the time label say "budget period" or "Time". A monthly budget makes no estimate in its first 3 days. This replaces the earlier rule "always the whole month".
- **Overview with different dates:** each budget is projected over its own days and the results are added. Budgets for one category are joined first. The text says that some budgets cover only part of the month.
- **QA-04 (BUG-057):** Google asks for the 18+ box on both tabs, before Google opens. The answer is still not stored; that needs a migration and approval (release checklist, decisions 7 and 8).
- **Texts:** What's new, the pace guide and `docs/PRIVACY_AND_DATA_FLOWS.md`. The Privacy Policy did not change; its statement is now true for every sign-up form.
- **Evidence:** frontend 821 passed (199 + 246 + 376, three parallel parts, `--maxWorkers=2`); backend 496 passed, 45 skipped; those 45 PostgreSQL tests then passed on throwaway local servers. TypeScript, ESLint, Vite build, `git diff --check`: exit 0. One-off check, not kept: 6,000 random cases (925 with shared categories) against an independent day-by-day model, for the API, the preview and every projection.
- **Browser, headless Chrome, local mock of Supabase, real backend, synthetic data:** the QA steps of all four items pass. Overview and Budgets at 320, 375, 768, 1280 and 1920 px: right figures, no sideways scrolling.
- **Not run:** the live site, real Google sign-in, a real phone, a screen reader, the 4 tests that need a local Supabase stack.
- **Limits:** remaining is a total, so an overspent smaller budget can sit beside money left; its own row shows it. A large early payment still raises the projection. If the app stays open past midnight, "after today" is updated at the next load.
- **Open from the audit:** QA-05 to QA-08.

## 2026-12-29 - Final review before v3.1.1: age asked once, older API, QA-05 and QA-07

Requested by the owner. On `dev` over `4bfbfa8`, uncommitted, together with the entry above. No migration, hosting, dependency or credential change. Results and commands: `docs/qa/PRE_RELEASE_QA_v3.1.1.md`, section 8.

- **Age (BUG-057), replaces the rule above:** existing Google users no longer tick a box. Accounts created from 29 December 2026 answer once after sign-in (`AgeGate`), before any account data is requested. Supabase does not report whether a sign-in created the account, and dates alone cannot tell who left without answering, so the answer is saved in `user_metadata`. Email sign-up saves it at once.
- **New stored data:** the time of the age answer. Privacy Policy, DPDP Notice, What's new and `docs/PRIVACY_AND_DATA_FLOWS.md` say so. Needs the owner's approval and the legal review.
- **Rejected for now:** a server-side record checked by the API. It needs a migration.
- **Older API:** a missing `spent_after_today` marks an API from before this release. The site then counts combined totals itself and leaves out forecasts it cannot calculate.
- **BUG-058, BUG-059:** forms cannot be switched during a request; an entry needs a date. **Open, non-blocking:** BUG-060, BUG-061.

## 2026-12-29 - SEO before v3.1.1

Requested by the owner. On `dev` over `5e2b417`, uncommitted, not deployed. Frontend and documents only. No dependency, hosting setting, sign-in, calculation or database change. Full report: `docs/SEO_IMPLEMENTATION_v3.1.1.md`.

- **Public pages:** home, preview, What's new and the four policies now have their own HTML file with title, description, canonical address and link preview. The list is `frontend/src/seo/pages.ts`; the build makes `robots.txt` and `sitemap.xml` from it.
- **Kept out of search:** `/auth/*` by header and in the page, unknown addresses in the page. Signed-in screens have no address of their own.
- **Sign In:** a heading and three short sentences below the version line say what Trakoria is. The page still fits a 1280 x 900 window.
- **Rejected:** a `404.html`, because it switches off the fallback that the sign-in return addresses use; offline claims, because the app needs a connection.
- **Evidence:** frontend 855 passed. TypeScript, ESLint, Vite build, `git diff --check`: exit 0. Headless Chrome on a local copy of Cloudflare's rules: all public, sign-in return and unknown addresses at 375 and 1280 px.
- **Not run:** the change on a Cloudflare deployment, Google's Rich Results Test, a real phone, a screen reader.
- **Later that day:** the Search Console tag was added to `frontend/index.html`. The Cloudflare preview site of `b9aadc6` served all seven public pages with their own title and canonical address, and `robots.txt` and the sitemap as files.

## 2026-12-30 - Small design refresh after v3.1.1

Requested by the owner after user comments about the design. On `dev` over `78c05ed`, uncommitted, not released. Frontend only. No dependency, API, database, hosting or calculation change. A full redesign was considered and postponed.

- **Font:** the monospace font and spaced capitals are gone from every live screen. Text uses the device's own interface font, so nothing is downloaded and the content policy is unchanged. Small labels grew from 10-11 px to 12-14 px. Category names are stored in lowercase and get a capital first letter by CSS.
- **Overview:** one headline ("You spent X more than you earned") with at most one short line under it, then income and total expenses. Budget remaining moved into the budgets card. The pace explanation, totals and projection are still there, under "How this is worked out". Same figures as before.
- **Transactions:** Edit and Delete appear when an entry is tapped, one entry at a time. The row is a button with `aria-expanded`, so it works from the keyboard. Deleting still asks first.
- **Not changed:** colours, navigation, layout of the other screens, and unused legacy components such as `Header.tsx` and `LedgerStream.tsx`.
- **Version:** 3.1.2 in `package.json` and What's new, with no date until it is released. v3.1.1 now shows 29 December 2026, the day it was merged to `main`.
- **Tests:** wording and the extra tap were updated in the tests; two were added (one open entry at a time, closed budget details).
- **Known flaky test:** `AuthLifecycle` "handles a rejected restoration promise without hanging" failed once in a full run and passed three times alone. It reads the error just before it is set. Not part of this change, not fixed.
- **Browser, built site, sample data:** Overview and Transactions in dark at 1360 px and light at 375 px; Budgets, Insights and the entry form in dark at 1360 px; sign-in in light at 375 px. No sideways scrolling at 320 px on Home, Txns, Budgets and More.
- **Not run:** a real account, a real phone, a screen reader, backend tests (unchanged).

## 2026-12-30 - Account menu in the sidebar (v3.1.2)

Requested by the owner. On `dev` over `4bae4f1`, uncommitted, not released. Frontend only; no dependency, API, sign-in or database change.

- **My account:** the box at the bottom of the sidebar is now a button with the name and the address. It opens shortcuts to each part of Settings. Escape or a press outside closes it.
- **Log out:** always in view under it, one press, same action as Settings, Session. Not shown in the preview, which has no account.
- **Sidebar:** stays in place while the page scrolls; on short windows only its links scroll. The app icon stands next to the name.
- **Settings:** the open part is now held by `DashboardPage` so the menu can choose it. A half-typed password still survives a look at another part. The list of parts moved to `utils/settingsSections.ts`.
- **Phones:** unchanged; Log out is under More, Session.
- **Tests:** `AccountMenu.test.tsx` is new; two tests now look for Log out inside the page, because the sidebar has one too.
- **Not run:** a real account, a real phone, a screen reader.

## 2026-12-30 - Transactions polish (v3.1.2)

Requested by the owner. On `dev` over `8f2621f`, uncommitted, not released. Frontend only; no dependency, API or database change.

- **Days:** the list and the chosen-day chip say "Mon, 28 Dec" instead of `2026-12-28`. Searching "28 dec" works; the old form still works too.
- **Icons:** each default category has its own line icon (`CategoryIcon.tsx`); a user's own category gets a tag. Hidden from screen readers, because the category is written next to it.
- **Filters:** on phones type, category and dates share one line, with short names while nothing is chosen. Their lists open wider than the filter. The search field has a magnifier instead of `>`.
- **Tests:** `TransactionsPolish.test.tsx` is new.
- **Not run:** a real account, a real phone, a screen reader.

## 2026-12-30 - Same buttons everywhere, release numbers (v3.1.2)

Requested by the owner. On `dev` over `8f2621f`, uncommitted, together with the Transactions polish. Frontend only; no dependency, API, sign-in rule or database change.

- **Green square:** the entry form opens with the amount focused, and the focus rule drew a square ring around the bare field inside its rounded box. Fields now show focus with a stronger edge on the whole box. Buttons and links keep the green ring for keyboard users.
- **Buttons and fields:** `utils/styles.ts` holds the only styles: main, secondary, delete, danger, field, and the row under a form. In every form Cancel comes before the main action, and on phones they share the width. "Cancel Esc" is now "Cancel"; Escape still closes dialogs. Budgets say "Save changes" like transactions.
- **Sign-in, age question, recovery, not-found page:** rounded, with the green main button of the app.
- **Editing an entry:** the amount shows the currency, as when adding one.
- **Release numbers:** older releases had none. By their size: 19 Dec is 2.0.0, 20 Dec is 2.0.1, 25 Dec is 3.0.0 and 28 Dec is 3.1.0. A test wants a number on every release, in falling order. Documents of v3.1.1 keep their name: they are records of that release.
- **Tests:** `consistentButtons.test.ts` is new and fails when a screen writes its own filled button.
- **Not run:** a real account, a real phone, a screen reader.

## 2026-12-30 - Details behind the Insights figures; release date (v3.1.2)

Requested by the owner. On `dev` over `eb22c33`, uncommitted. Frontend only; no dependency, API or database change.

- **Release date:** v3.1.2 is dated 30 December 2026, the owner's release day.
- **Insights:** the four figures are buttons. One at a time opens its details under the row (`InsightDetails.tsx`): what was spent and what changed since last month; the sum behind the average, with the days that raise it; income against spending; and every budget at risk with its pace, the reason and its largest expenses. Budgets that are not at risk are named too.
- **Same rules:** 80% used is still the limit for "at risk". Pace and coverage come from `budgetPace.ts`, so Insights and Budgets cannot disagree.
- **Tests:** `InsightDetails.test.tsx` is new.
- **Not run:** a real account, a real phone, a screen reader.

## 2026-12-30 - Month selector only where it matters; stuck calendar day

Requested by the owner. On `dev` over `6e056dd`, uncommitted, after v3.1.2 went live. No version number or release note yet. Frontend only; no dependency, API, database or calculation change.

- **Month selector:** hidden on Data, Settings and Help & feedback. It stays on Overview, Transactions, Budgets and Insights. The chosen month is kept in `App.tsx`, so it is the same after visiting the other screens.
- **Data:** exports always hold every month, so the selector suggested a filter that does not exist. The budget figures inside the JSON backup are for the chosen month, so its button now names that month.
- **Calendar fix:** a day chosen in one month stayed active in the next one and hid every entry, with no day marked. It now applies in its own month only, and is back when that month is.
- **Tests:** `MonthSelector.test.tsx` is new.
- **Not run:** a real account, a real phone, a screen reader.

## 2026-12-30 - Calendar look, month list, Edit and Delete

Requested by the owner. On `dev` over `b0b6593`, uncommitted. No version number or release note yet. Frontend only; no dependency, API, database or calculation change.

- **Calendar** (`components/TransactionCalendar.tsx`, moved out of `DashboardPage.tsx`): days with entries are filled, empty days are plain, today has a green ring and the chosen day is solid green. A dot marks income, which was not shown before. A day ahead can be chosen when it has an entry. The panel is as tall as the calendar, and stays in view beside a long list on wide screens.
- **Calendar, second step:** three shades show the lighter and heavier spending days, by rank so that one large expense does not flatten the rest. Under the days: spent, income and days without spending for the month, or the same for the chosen day with "Show all days". New colours `heat-1` to `heat-3` in both themes.
- **Month list** (`components/ui/MonthPicker.tsx`): replaces the browser's own list. Twelve months at a time, a step by year, and "Go to this month". `monthKeysAround` is gone with the old list.
- **Edit and Delete:** the same size, inside the open entry; half the width each on phones. Budgets use the same row (`ITEM_ACTIONS` in `utils/styles.ts`).
- **Tests:** added to `MonthSelector.test.tsx`; two colour pairs added to the contrast test.
- **Not run:** a real account, a real phone, a screen reader.

## 2026-12-31 - API trial on Vercel prepared (BUG-030)

Requested by the owner after the live API answered `429` again and nobody could sign in. On `dev` over `110f8cc`, uncommitted. **Nothing deployed**; the live site still uses Render.

- **Seen today:** `trakoria-api` gave `429` with `cf-mitigated: challenge` to every request, also from a browser on the live site. `trakoria-api-2`, same commit, woke in about 30 seconds and answered with the right CORS header. Later both answered. Not a code or CORS fault.
- **Added:** `backend/index.py`, `backend/vercel.json`, and the Vercel commit id in `/healthz`. The API is unchanged.
- **Checked:** a clean Python 3.12 copy gave the same answer as the current API in 373 of 373 comparisons with invented data. 498 backend tests pass on 3.11 and 3.12.
- **Not run:** Vercel's own build, wake-up time, a real account. Steps, pass marks and the way back: `docs/VERCEL_API_TRIAL.md`.

## 2026-12-31 - v3.1.3: site prepared for the API on Vercel (BUG-030)

The owner chose Vercel after reading the privacy finding in `docs/VERCEL_API_TRIAL.md`. On `dev` over `d35b087`, uncommitted. The live site still uses Render until `VITE_API_BASE_URL` changes.

- **Security header:** `connect-src` allows `https://trakoria.vercel.app`. Both Render addresses stay, for the way back.
- **Policies:** Vercel is named as server and Render as backup. The Privacy Policy says that Vercel's data processing terms do not cover the free plan, that Vercel may use content to improve its services, and that AI training is switched off. The last point needs the owner's setting before the release.
- **Version 3.1.3:** also describes the calendar, month list and buttons that went live without notes. It announces the new provider, as the policy promises.
- **Not run:** a real account through Vercel, a real phone, legal review.

### Switched to Vercel, 2026-12-31

- v3.1.3 is live (`main` `79cc44a`). The owner confirmed that AI training is off in Vercel and changed `VITE_API_BASE_URL`; the live site has used `https://trakoria.vercel.app` since 10:13 UTC at the latest.
- Before the switch, five visits after 21 quiet minutes each answered in 0.8 to 2.2 s without an error.
- Render stays as the way back for two weeks. The owner signed in on the live site and added, edited and deleted one entry: all worked (reported by the owner). A real phone was not reported.
