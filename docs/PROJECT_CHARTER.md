# Trakoria Project Charter

> **Track Money. Own Your Data.**

| | |
|---|---|
| Status | **PROPOSED**, awaiting Yash's approval |
| Drafted | 2026-12-24, against `dev` at `20e0249` |
| Owner | Yash |
| Purpose | The first document to read before any engineering, product or infrastructure work |

**How to read it**

- **IMPLEMENTED**: present in the code at the commit above. **PARTIAL**: present with a known gap. **PLANNED**: agreed direction, not built. **UNDECIDED**: needs a decision from Yash (section 20).
- Code, Git, tests and the live deployment outrank this document for facts. This document outranks older documents for direction.
- Sections 1 to 17 change only by an explicit decision. Section 18 is a dated snapshot and will go out of date.
- This repository is public. Never put secrets, personal data or user records in this file.

## Contents

1. Product vision
2. Users and what makes Trakoria different
3. Functional requirements
4. Current architecture
5. Database and authentication
6. Financial correctness
7. Data ownership and privacy
8. Free-only infrastructure policy
9. Reliability
10. Scalability and performance
11. Security requirements
12. Engineering standards
13. Coding conventions
14. Testing and QA
15. Roles and working method
16. Git ownership
17. Deployment and release approval
18. Roadmap and known limitations (snapshot)
19. Long-term architecture
20. Unresolved decisions
21. Sources and document map

## 1. Product vision

Trakoria is a personal finance platform. It helps people understand where their money goes, record income and expenses, manage budgets, learn from their habits, and reach their records reliably.

The tagline makes two promises:

- **Track Money:** quick, correct recording and clear summaries.
- **Own Your Data:** honest data handling, with access, export and deletion under the user's control.

The tagline is a direction the product must earn. It is not evidence for any security claim.

**Principles, in order when they conflict:**

1. Correctness
2. Security and privacy
3. Reliability
4. Scalability
5. Maintainability
6. Performance
7. User experience
8. Infrastructure cost efficiency

Do not improve one by silently weakening another. State the trade-off. Cost is last in this list because it is not traded off at all: free-only is a fixed constraint (section 8).

## 2. Users and what makes Trakoria different

**Users:** people who want to manage everyday money without accounting knowledge. Current formatting and defaults suit India (rupees, Indian digit grouping).

**Intended difference:**

- Fast manual entry, without linking a bank account.
- Exact figures that agree on every screen.
- A plain account of where data lives and who can access it.
- Complete export at any time.
- A focused product with a terminal-inspired look, not an accounting suite.

These are design goals. No market research in the repository supports a claim of superiority over other products.

## 3. Functional requirements

| Area | Capability | State |
|---|---|---|
| Account | Email and password sign-up and sign-in, Google sign-in, sign-out, password recovery and change | IMPLEMENTED |
| Account | Session restored after refresh | IMPLEMENTED; lost if the browser denies storage (BUG-016) |
| Account | Account deletion | PLANNED (T-016) |
| Transactions | Add, edit and delete income and expenses, with date, category and note | IMPLEMENTED |
| Transactions | Search, filters, day calendar, month selection | IMPLEMENTED |
| Budgets | Weekly, monthly, yearly and custom budgets; add, edit, confirmed delete | IMPLEMENTED |
| Overview | Income, spending, net cash flow, budget remaining, budget projection, budgets needing attention | IMPLEMENTED |
| Insights | Top category, budgets at risk, entry count for the selected month | PARTIAL; deeper insights are T-015 |
| Data | CSV of all transactions; JSON of all transactions and budgets | IMPLEMENTED; no menu route on phone-width layouts (BUG-028) |
| Data | Import, restore, verified backups | PLANNED (T-016) |
| Categories | 14 defaults per account, read-only to users | PARTIAL: the interface offers only Salary and Other for income, although Bonus and Extra Income exist in the database |
| Categories | User-defined categories | UNDECIDED |
| Currency | Rupees only in the interface; the database has a currency column | PARTIAL |
| Mobile | Responsive web layout | PARTIAL (T-014) |
| Mobile | Installable PWA | PLANNED (T-014) |
| Offline | Any offline use | PLANNED; **nothing is implemented** |
| Android | Capacitor application | PLANNED (T-017) |
| AI | Financial assistant | Parked by Yash on 2026-12-19 (T-018) |
| Telegram | Bot entry | Removed on 2026-12-19; optional idea only |

**Out of scope unless decided otherwise:** bank linking, subscriptions, real-time collaboration, microservices.

## 4. Current architecture

```text
Browser (React, on Cloudflare Pages)
   |-- sign-in and session --------> Supabase Auth
   |-- HTTPS + user's access token -> FastAPI (Render Free, Singapore)
                                        |-- verifies the token
                                        |-- user's token --> Supabase REST --> PostgreSQL + RLS
```

| Layer | Technology | Notes |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS | `frontend/`; tests with Vitest |
| API | Python, FastAPI | `backend/`; tests with pytest |
| Identity | Supabase Auth | The only identity source |
| Database | Supabase PostgreSQL 17 | Region recorded as probably Sydney; not confirmed |
| Frontend host | Cloudflare Pages | Deploys from `main` |
| API host | Render Free | Two services from the same code; no automatic failover |

**Backend responsibilities**

| Module | Responsibility |
|---|---|
| `backend/api.py` | Routes, CORS, request context |
| `backend/schemas.py` | Request validation |
| `backend/auth.py` | Token verification |
| `backend/config.py` | Settings from the environment |
| `backend/accounting/` | Money, dates and budget rules; no network or database access |
| `backend/postgres/financial.py` | Supabase calls and response building |

**Frontend responsibilities**

| Location | Responsibility |
|---|---|
| `services/` | All API and Supabase access |
| `auth/` | Session and identity state |
| `hooks/useTransactions.ts` | Financial data loading and changes |
| `pages/`, `components/`, `layouts/` | Interface |
| `utils/` | Money, dates, currency, passwords |

**Configuration facts**

- `VITE_API_BASE_URL` is fixed when the frontend is built. Changing it needs a rebuild.
- The CSP in `frontend/public/_headers` lists allowed API and Supabase hosts. A new host must be added there first.
- `CORS_ORIGINS` must list the production site. If it is unset, the API silently allows only localhost.
- Only public values belong in `VITE_*` variables.

## 5. Database and authentication

**Tables:** `categories`, `transactions` and `budgets`. Every row has a `user_id` that references `auth.users`.

**Isolation**

- Row Level Security limits rows to `user_id = auth.uid()`.
- Signed-in users may read categories, and read, add, change and delete their own transactions and budgets. Anonymous users have no table access.
- The API uses the signed-in user's own token, not a service-role key, so RLS applies to every request.
- The API takes ownership from the verified token and never from the client.
- Triggers check that a transaction or budget uses a category owned by the same user and of the right type.

**Integrity**

- Amounts are `numeric(12,2)` and greater than zero.
- Category names are unique per user and type, ignoring case.
- Budgets are unique per user, category, period and start date.
- Transactions have a UUID primary key. The API does not yet accept a client-generated ID, so repeating an unclear save can create a duplicate.

**Default categories**

- A trigger on `auth.users` adds the defaults when an account is created. It does not run at sign-in.
- Accounts older than the trigger were not filled in (BUG-031).
- An all-user backfill exists only as a draft: `supabase/review/003_backfill_default_categories.sql.draft`.

**Migrations**

- `001` and `002` are applied to the hosted project. Never edit an applied migration; add a new one.
- Every migration needs a local run, a review, a rollback or recovery plan, and Yash's approval. Rerun `supabase/review/hosted_security_audit.sql` afterwards.

**Authentication**

- Supabase stores and checks passwords. Trakoria must not build its own password system.
- The API verifies token signature, issuer, audience and expiry (RS256 or ES256).
- The browser keeps the Supabase session in browser storage. Any script running on the site could read it, which is why the CSP matters.

## 6. Financial correctness

- Never use binary floating point for money. The backend uses `Decimal`, the API sends decimal strings, and the interface calculates in integer paise.
- Reject invalid amounts. Never round silently.
- Dates are calendar dates without a time. The client sends its local date and the viewed month.
- Budget periods follow the calendar: monthly is the viewed month, weekly runs Monday to Sunday, yearly is the calendar year, and custom covers its own dates.
- "Left to spend" covers active monthly budgets only. Spending outside them is shown separately.
- Overview, lists, budgets, insights and exports must agree.
- Keep each financial rule in one place. If a rule moves to SQL or another language, prove the results match before switching.

## 7. Data ownership and privacy

These are separate properties. Do not use one as evidence for another.

| Property | State | What it means |
|---|---|---|
| Account isolation | IMPLEMENTED | One user cannot read another's rows through the app or database API; tested locally with two users, and hosted settings audited on 2026-12-19 |
| Encryption in transit | IMPLEMENTED | HTTPS between the browser, hosts and Supabase |
| Encryption at rest | Provider-managed | Handled by the provider; not verified by this project |
| Limited administrator access | **NOT PROVIDED** | People with privileged database access can read financial records |
| End-to-end encryption | **NOT IMPLEMENTED** | Research only |
| Zero-knowledge | **NOT IMPLEMENTED** | Do not claim it |
| Offline-first or local-only storage | **NOT IMPLEMENTED** | Data is stored in the cloud |
| Export | IMPLEMENTED | CSV and JSON |
| Account deletion | PLANNED | Not available in the app |
| Privacy policy and provider disclosure | PLANNED | Required before a public release |

**Rules**

- Collect only what the product needs.
- Name every provider that handles user data. Adding one is a privacy decision.
- Add no analytics or marketing tools without a decision and appropriate consent.
- Never log tokens, notes, amounts or email addresses.
- Never use real users' financial records in tests, documents or prompts.

**Client-side encryption** needs its own architecture decision first, covering keys, recovery, several devices, totals and search, export, migration and a threat model.

## 8. Free-only infrastructure policy

Trakoria must run on free infrastructure. This is a strict business constraint.

- No paid plan, paid API, paid domain or recurring service.
- No design that quietly depends on a later upgrade.
- Paid options may appear only as information, never as the default recommendation.
- Avoid services that can bill automatically. A payment card or billing account needs Yash's decision.
- Check official terms, not only quotas. A free plan that forbids production or commercial use is not a permanent home.
- When a free limit is reached, degrade clearly and protect data.
- If free services cannot meet a requirement, say so plainly.

**Known limits, checked against official pages on 2026-12-24.** Recheck before deciding.

| Service | Limit that matters |
|---|---|
| Render Free | Sleeps after 15 minutes; 750 instance hours a month per workspace; documentation says not for production |
| Cloudflare Workers Free | 100,000 requests a day; 10 ms CPU per request; 50 outgoing requests per request |
| Vercel Hobby | Personal or non-commercial use only |
| Supabase Free | 500 MB database; 5 GB egress; two active projects; pauses after a week of low activity; no automatic backups |

## 9. Reliability

**Requirements**

- Every network call has a time limit.
- Safe reads may retry with exponential backoff, random jitter and a fixed total limit.
- Never retry a financial change automatically unless it is protected against duplication.
- After an unclear save, check what was stored and tell the user.
- A failed refresh must not remove data already on screen. Mark it as possibly out of date.
- Say "session expired" only when the session is actually invalid. A provider failure is not a sign-out.
- Do not use fixed sleeps or keep-awake traffic as the reliability design.
- A healthy `/healthz` does not prove that sign-in or the database works.

**Current state: PARTIAL**

- Identity checks retry timeouts only. HTTP 429, 502, 503 and 504 and connection failures stop at once.
- Dashboard reads have no time limit or automatic retry, and a failed refresh clears visible data.
- A failure to fetch Supabase's signing keys is reported as an invalid token.
- Host error pages lack CORS headers, so the browser often sees a connection failure instead of a status code.

**Backups:** none are automatic. A user export is not a tested database backup. Verified backup and restore is required before a public release.

## 10. Scalability and performance

- Keep API instances stateless.
- Page or bound every list. Request only the needed columns and dates.
- Add an index, cache or queue only after measuring a problem.
- Measure cold start, warm API time, database time and rendering separately, and record the method.
- Design for more users, longer histories and larger exports, not only today's accounts.

**Current state**

- Database reads are paged. The dashboard reads the viewed month plus any dates its budgets need.
- The interface receives and renders the whole month without paging.
- Exports are built in memory.
- Moving totals into the database is planned for T-015, subject to section 6.

## 11. Security requirements

- Verify the user on every financial route, and keep RLS as an independent second barrier.
- Test that one user cannot read, change, delete or attach to another user's data.
- Use parameterized or safely encoded filters. Validate all input at the boundary.
- Keep the service-role key out of the frontend and normal request path.
- Keep secrets out of Git, logs, documents and build output.
- Return safe error messages. Log enough to diagnose without personal data.
- Keep frame protection, the enforced CSP and API docs disabled in production.
- Review dependencies and their licences before adding them.
- Consider rate limits for expensive or sensitive routes. The API has none today.

**Sample data:** `data.json` and `data.js` in the repository root are left over from the original prototype. Yash confirmed on 2026-12-24 that they contain sample data, not real records. Never commit real financial records to this public repository.

## 12. Engineering standards

**General**

- Understand the cause before changing code.
- Make the smallest complete change that fits the design.
- Prefer clear modules with one responsibility. Avoid early abstraction.
- Do not duplicate business rules.
- Do not swallow exceptions or hide failures.
- Do not hard-code user-specific assumptions.
- Add a dependency only with a written reason.
- Do not weaken types, validation, security or tests to make a build pass.

**Frontend**

- Strict TypeScript, reusable hooks and components, and all API access through `services/`.
- Every data view has loading, empty, success and error states.
- Protect against late responses after an account or month change.
- Support keyboard use, visible focus, labels and phone widths.

**Backend**

- Routes stay thin. Put financial rules in `accounting/` and data access in its own layer.
- Validate requests and define response shapes explicitly.
- Use consistent status codes. Distinguish user error, conflict, missing data, provider failure and expired session.
- Operations that change several records must be atomic.

**Known gaps**

- `frontend/src/pages/DashboardPage.tsx` has 1,026 lines and several responsibilities.
- `backend/postgres/financial.py` has 702 lines and mixes access, rules and formatting.
- Several older dashboard components, including `ActivitySidebar.tsx`, are not used by the app.
- API responses have no declared response models.
- Provider conflicts such as a duplicate budget are returned as a general 502.

Address these when related work touches them, with tests, not as unrelated cleanup.

## 13. Coding conventions

- Follow the style of the surrounding file.
- Python: type hints, `snake_case`, small pure functions for financial rules.
- TypeScript: explicit types at API boundaries, `PascalCase` components, `useName` hooks.
- Name constants that carry meaning, including limits and time-outs.
- Comments explain why, not what.
- User messages are short and plain, and say what to do next.
- Commit messages: `type(scope): description`, with a bug ID where one exists.

## 14. Testing and QA

- Every feature has suitable tests. Every fixed bug has a permanent test that fails without the fix.
- Cover normal, negative, boundary, failure and recovery cases.
- Protect user isolation, exact money and duplicate prevention with tests.
- Use synthetic data and isolated local databases. Never run destructive tests in production.
- Tests that check SQL text do not prove database behaviour. Say which kind was run.
- Record the command, commit, counts, skips and limits in `docs/progress/DEVELOPMENT_LOG.md`.

**Results:** PASS (run and met), FAIL (run and not met), BLOCKED (a prerequisite is missing), NOT RUN, NOT APPLICABLE. Never report an unexecuted check as PASS.

**Standard checks**

| Check | Command |
|---|---|
| Frontend tests, lint, build | In `frontend/`: `npm test`, `npm run lint`, `npm run build` |
| Backend tests | `python -m pytest backend/tests` |
| Database contract tests | `python -m pytest supabase/tests` |

There is no automated CI. Checks run only when someone runs them.

**Done means:** cause and intent recorded, tests added, isolation and failure paths checked, documents updated, limits stated, and exact Git commands given to Yash.

## 15. Roles and working method

| Role | Responsibility |
|---|---|
| Yash | Product decisions, priorities, approvals, all Git operations, infrastructure and releases |
| ChatGPT | Planning, prompt preparation and independent review |
| Claude | Investigation, approved implementation, evidence, documentation and proposed commands |
| Codex | QA and regression checks when assigned |

AI output is advice until verified. No AI assistant approves its own release.

**Method:** read this charter, inspect the current state, explain the cause with evidence, propose scope and risks, wait for approval, implement only that scope, test, then report.

**Always ask before:** migrations, production data or settings, permissions, new services, deleting files, or widening scope. Preserve all dirty, untracked and ignored files in every worktree.

## 16. Git ownership

**Yash performs every Git operation that changes anything.**

Claude may inspect status, history and diffs, and suggest staging, commit, push and merge commands.

Claude must never run `git add`, `commit`, `push`, `merge`, `rebase`, `reset`, `clean` or `stash`, create, switch or delete branches, or run deployment commands.

- Name exact files. Do not use `git add .` or `git add -A` without explicit approval.
- Keep each commit to one purpose.
- Work happens on `dev`. `main` changes only through a reviewed pull request from `dev`.

Every implementation report ends with: files changed, tests and results, final Git status, exact commands, commit message, push instructions, and deployment steps marked as needing approval.

## 17. Deployment and release approval

- Merging to `main` deploys the frontend and API automatically. Treat a merge as a production release.
- A passing QA verdict is not permission to deploy.
- A release needs a scope, tested commit, risks, rollback steps, post-deploy checks and Yash's approval.
- Database changes are approved separately and must work with both the old and new application during rollout.
- Verify after release, including signed-in reads, then record the evidence.

**Before a public release:** reliable API behaviour, tested backups and restore, account deletion, privacy policy and terms, monitoring, a security review, and hosting terms that permit the intended use.

## 18. Roadmap and known limitations (snapshot, 2026-12-24)

Recorded release: `main` at `17f625d`. Recheck before relying on this section. Task and bug details belong in `docs/ROADMAP.md` and `docs/qa/BUG_TRACKER.md`.

| Task | Goal | State |
|---|---|---|
| T-013 | Production stabilization | **FAIL (HOLD)**: the API wakes unreliably; live signed-in checks are blocked |
| T-014 | Mobile and PWA | Planned; must not start before T-013 is reviewed |
| T-015 | Financial intelligence | Planned |
| T-016 | Backups, restore, deletion and lifecycle | Planned |
| T-017 | Android | Planned; store registration has a fee, which conflicts with section 8 unless approved |
| T-018 | AI assistant | Parked |

**Main limitations**

- Both Render services sometimes return 429 or 502 while waking. The evidence points to the free wake-up process; Render has not confirmed it.
- Resilience and duplicate protection gaps are listed in sections 5 and 9.
- Supabase Free has no automatic backups and can pause.
- There is no monitoring, CI, privacy policy or account deletion.

## 19. Long-term architecture

**Direction**

- One product, one identity system and one set of financial rules for web and future mobile clients.
- PostgreSQL remains the source of truth, with RLS as a permanent safeguard.
- Keep the API portable. Provider-specific code stays at the edges.
- Prefer an API host without the 15-minute sleep, with terms that allow a public product.
- Serving the API from the same address as the site would remove CORS as a failure point.
- Cloudflare is the leading candidate to investigate. It is **not** an approved migration.

**Offline** must begin with a design covering unique operation IDs, a queue, conflicts, sync status, shared devices, sign-out and local data protection. The roadmap currently allows only an offline app shell, with no financial data stored on the device.

## 20. Unresolved decisions

| ID | Decision | Why it matters |
|---|---|---|
| D1 | Should the repository stay public? | This charter and the bug tracker describe current weaknesses. The prototype data is confirmed sample data |
| D2 | Will Trakoria be used commercially, and when? | Determines which free plans are allowed |
| D3 | Which free API host replaces or remains alongside Render? | Reliability; needs a trial |
| D4 | May a service that requires a payment card be used if its expected cost is zero? | Affects hosting choices |
| D5 | How will backups be made and restore tested at no cost? | Risk of permanent data loss |
| D6 | Should the app repair accounts with no categories, or is a one-time backfill enough? | BUG-031; self-repair needs a reviewed database function |
| D7 | Which income categories should the interface offer, and may users create their own? | Interface and database differ today |
| D8 | Will Trakoria support more than rupees? | Affects totals and budgets |
| D9 | How much offline use is intended? | Privacy and data integrity |
| D10 | Should client-side encryption be researched, and when? | Large effect on recovery, search and totals |
| D11 | Should the Supabase region be confirmed or changed? | Latency; a move is a data migration |
| D12 | Which charter is authoritative? | See section 21 |

## 21. Sources and document map

| Document | Use |
|---|---|
| This charter | Permanent direction, once approved |
| `docs/TRAKORIA_PRODUCT_VISION_AND_ENGINEERING_CHARTER.md` | Earlier charter dated by its content to December 2026; found untracked in the main checkout. This draft carries forward its rules |
| `docs/ROADMAP.md` | Task order and state |
| `docs/qa/BUG_TRACKER.md` | Bugs and evidence |
| `docs/progress/DEVELOPMENT_LOG.md` | Chronological record |
| `docs/release/` | Release plans and verification |
| `docs/SUPABASE_*.md` | Database security reviews and the migration checklist |
| `STARTUP.md` | Local setup is useful; its prototype, debt and role sections are historical |
| `docs/progress/handovers/` | Historical handovers |
| `Readme1.md` | **Outdated:** describes a SQLite, offline-first, Telegram prototype |
| `README.md` | **Outdated** file listing |

Where an older document conflicts with this one, record the conflict and ask Yash. Do not delete or rewrite historical documents.

**Changing this charter:** propose the change with its reason, get Yash's approval, update the affected section, and record the decision in the development log.
