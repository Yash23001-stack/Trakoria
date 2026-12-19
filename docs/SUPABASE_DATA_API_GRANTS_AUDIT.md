# T-010.3 — Supabase Data API grants audit

Reviewed 2026-10-21. Source audit only; hosted ACLs/history were not queried.
No hosted migration, financial-data test, environment change, commit, push or deployment.

Remediation follow-up: [the security review](SUPABASE_GRANTS_RLS_SECURITY_REVIEW.md)
records the current local-test guards, seeded-category fixtures and 41 passing
offline tests. Validation results below describe the earlier audit, not the
remediation run. Migration 002 restricts seeder EXECUTE/ownership; it does not
add an inline caller-ID check. Hosted installation and runtime behavior remain
unverified.

Supabase's [official announcement](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
states that the October 30, 2026 rollout stops automatic grants on **new** public
tables. Existing objects retain their grants. SQL privileges decide whether a
role can access an object; RLS separately constrains the rows it can access.
An RLS policy does not grant SELECT/INSERT/UPDATE/DELETE.

## Table-by-table findings

“Current” below describes repository SQL, not verified production state. Migration
001 contains no explicit table grants: actual privileges after 001 alone depend
on project defaults and subsequent administrator changes. All three tables have
RLS enabled in 001; its policies initially apply to PUBLIC with owner checks.

| Public table | Current explicit grants after 001 → 002 | Required authenticated operations | RLS after 002 | Migration action |
| --- | --- | --- | --- | --- |
| `categories` | None in 001 → SELECT to authenticated; explicit SELECT/INSERT to trusted postgres; no anon rights | SELECT for category lookup, listing and embedded transaction/budget category reads | SELECT only, TO authenticated, USING `user_id = auth.uid()`; three write policies removed | Already supplied by 002; no additional migration |
| `transactions` | None in 001 → SELECT, INSERT, UPDATE, DELETE to authenticated; no anon rights | SELECT/INSERT/UPDATE/DELETE for listing, creation, editing, deletion, export and backup reads | Four policies TO authenticated; SELECT/UPDATE/DELETE USING owner check; INSERT/UPDATE WITH CHECK owner check | Already supplied by 002; no additional migration |
| `budgets` | None in 001 → SELECT, INSERT, UPDATE, DELETE to authenticated; no anon rights | SELECT/INSERT/UPDATE/DELETE for listing, creation, editing and deletion | Four policies TO authenticated; SELECT/UPDATE/DELETE USING owner check; INSERT/UPDATE WITH CHECK owner check | Already supplied by 002; no additional migration |

002 revokes table privileges from PUBLIC, anon, authenticated and authenticator
before granting the above minimum. It checks **effective table and column**
privileges, so unexpected inherited access fails the migration. Authenticated has
public schema USAGE; TRUNCATE, REFERENCES, TRIGGER and MAINTAIN are not granted to
ordinary API roles. service_role's existing table/column administrative privileges
are snapshotted and preserved, not expanded from a blanket new grant. Its
BYPASSRLS status is an asserted prerequisite; the app does not use that role for
financial requests.

Evidence: `backend/postgres/financial.py` sends the public API key plus the user's
JWT to `/rest/v1`. The JWT selects the authenticated database role; the public key
does not mean the request should receive anon table grants. The frontend Supabase
client handles Auth; no application RPC calls or direct financial Supabase table
calls were found in frontend source. The financial REST client uses only these
three tables. Categories have no application write endpoint. Transaction and
budget ownership/type guards also remain installed.

## Other objects and dependencies

| Objects | Data API use and privilege requirement |
| --- | --- |
| `public.set_updated_at()` | Internal trigger function for three tables; SECURITY INVOKER after 002; no direct RPC use |
| `public.ensure_owned_category_matches_transaction()` | Internal transaction owner/type guard; SECURITY INVOKER; no direct RPC use |
| `public.ensure_owned_category_matches_budget()` | Internal budget owner/expense-type guard; SECURITY INVOKER; no direct RPC use |
| `public.create_default_categories_for_user(uuid)` | Internal signup seeder; SECURITY DEFINER owned by postgres; must not be callable by API users with arbitrary target IDs |
| `public.handle_new_auth_user()` | Internal Auth INSERT trigger; SECURITY DEFINER owned by postgres; invokes seeder |
| Sequences | None created or referenced; UUID IDs use `gen_random_uuid()`. No sequence grants needed |
| Views, materialized views, custom RPC endpoints, types or procedures | None defined by application migrations |
| Indexes and triggers | Six named indexes plus three primary-key indexes; three timestamp triggers, two category guards and one Auth signup trigger. No separate API object grants required |
| `pgcrypto` extension | Installed by 001; extension-owned functions are not app RPC endpoints. `gen_random_uuid()` is available as a PostgreSQL builtin in PG17. No broad extension-function grants added |
| `auth.users`, `auth.uid()` | Supabase-managed dependencies, outside public. Foreign keys/signup trigger and policy identity lookup require existing platform privileges; see foundation checklist preflight. No Auth schema changes |
| 002 temporary ACL snapshot | Session-local `pg_temp` table, ON COMMIT DROP; not a public Data API object |

002 denies direct EXECUTE on all five functions to PUBLIC, anon, authenticated,
authenticator and service_role. Trusted postgres execution remains explicit.
Installed triggers still invoke their functions without granting direct RPC
EXECUTE to clients. All five functions have trusted `pg_catalog, pg_temp` search
paths after 002. Source review confirms this design; database execution remains
pending. No policies or JWT verification were weakened by this audit.

All SQL artifacts were inspected: two runnable migrations, the inert all-user
backfill draft, aggregate category preview and the existing catalog-only snippet.
The preview, snippet and backfill draft create no new public objects. The backfill
draft remains outside migrations and is not required for this grants change.

## Reset and future migration contract

Keep historical 001 unchanged, as required by the existing migration checklist
and baseline test. 002 already repairs its ACL dependence, including on a reset
with automatic exposure disabled. Adding a duplicate grants-only migration would
not improve the final schema. Apply both migrations before opening financial
traffic; 001 alone still has the original helper exposure/category-write risks.
The existing checklist describes containment across their separate transactions.

Local `supabase/config.toml` now sets `api.auto_expose_new_tables = false`, so a
future disposable local reset exercises the explicit-grant configuration. This
does not change a hosted project's settings or a running database's ACLs.

Every future public table migration must contain, in the same migration:

1. Table creation, RLS enablement, explicit minimum role grants and owner policies
   for each permitted operation. Pair UPDATE USING with WITH CHECK.
2. Explicit revocation of unwanted default/PUBLIC/anon rights when necessary;
   review effective column privileges and role membership too. Do not grant
   TRUNCATE or bypass roles to authenticated users.
3. Only actually required sequence privileges if a sequence is introduced.
4. An explicit decision about function EXECUTE/view access if introduced. Prefer
   invoker security for user-facing views/functions and preserve owner isolation.

`supabase/tests/test_data_api_grants.py` guards the current inventory, local
configuration, absent sequence dependence, absence of blanket/anon grants, and
future table creation with same-file grants/RLS/policies. The historical 001
exception is checked together with 002. This is a source lint for the project's
unquoted public DDL style, not a general SQL parser or proof of future policy
semantics; update the inventory and security tests deliberately for new objects.

## Hosted action for review

No emergency grant is justified solely by the email. Existing grants persist.
An operator can run `supabase/review/data_api_grants_audit.sql` on the intended
project: it reads catalogs only and returns effective table/column/schema/function
rights, policies and object inventory without reading financial rows. It is not
a migration and was not executed here. MAINTAIN checks assume PG17, matching 002.
Missing objects/roles produce NULL or absent results and must not be treated as a pass.
service_role table privileges are informational: compare them with the reviewed
pre-migration baseline rather than inferring required new administrative grants.

- If 002 is installed and effective rights/policies match the table above, no
  grant migration is needed for these existing tables.
- If only 001 is installed, review the existing 002 package and its prerequisites
  before a separately authorized rollout. Availability today does not establish
  least privilege. Do not replay 001 or apply blanket grants.
- If hosted schema/history differs, reconcile that evidence before preparing a
  targeted forward migration. Do not assume the local ledger describes hosting.

## Validation and remaining limits (original audit snapshot)

- Offline migration tests: **26 passed in 0.11s**, no failures/skips. Command:
  `backend/.venv/Scripts/python.exe -B -m pytest supabase/tests -q -p no:cacheprovider --confcutdir=supabase/tests --tb=short`
  with plugin autoload disabled. Socket connections are blocked by the fixture.
- Historical foundation tests: **12 passed in 0.04s**, no failures/skips, using
  `pytest.main` with `--noconftest`, plugin autoload disabled and network/SQLite
  connections blocked before imports. No backend app fixtures or dotenv loaded.
- Python `tomllib` parsed local config and verified explicit-grant mode; passed.
- `git diff --check`: passed.
- Added `supabase/tests/data_api_grants.test.sql`: eight catalog-only pgTAP checks
  for RLS enablement, schema USAGE, effective table/column ACLs, exact owner
  policies and internal-function denial. Intended for `supabase test db --local`
  after `supabase db reset --local` in a disposable local stack. **Not executed**.
- `docker version --format '{{.Server.Version}}'` could not connect to
  `dockerDesktopLinuxEngine` (named pipe absent). No reset, live SQL lint, pgTAP,
  PostgreSQL parsing/execution or PostgREST/JWT integration run was possible.
  Source contracts/TOML validation do not establish runtime schema correctness.
- Existing backend RLS integration tests assume authenticated category INSERT
  (the 001 contract) and need alignment with 002's read-only categories before
  reuse. Their fixture accepts generic SUPABASE_URL without a local-only guard;
  they were excluded and must not be run with production configuration. This
  audit's tests neither load that fixture nor connect to financial data.

Before release, run the clean reset and pgTAP checks on an isolated local PG17
stack, then verify synthetic-user signup, two-user reads/writes, rejected owner
reassignment, denied category writes and denied anon access through PostgREST.
No production financial data is needed for those checks.
