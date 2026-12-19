# T-010 — Grants and RLS security review

Reviewed 2026-10-21 in `C:\Yash Personal\Trakoria-worktrees\grants-audit`.
Branch `codex/supabase-grants-audit`; HEAD and expected base both
`df0365d4d91a79978d89a62c2a01ac433e51678c`.

## Transport follow-up — 2026-10-22

The previous urlopen-only JWKS claim was incomplete for installed PyJWT 2.15.1.
The [transport remediation report](SUPABASE_TRANSPORT_GUARD_REMEDIATION.md)
supersedes that claim: the diagnostic is now mock-only, with real transport
disabled at HTTP/socket boundaries. The audit-worktree T-012 compatibility
candidate isolates synthetic settings and preserves rejection checks; the main
checkout is untouched. Current offline validation is 130 passed plus 33 passing
subtests, with zero failures/skips. Earlier results and live-test instructions
below are historical; no real database test is enabled by this diagnostic.

## Remediation status — 2026-10-21

**Current verdict: STATIC AUDIT COMPLETE for the authorized offline remediation.**
F2 and F3 are fixed in source and checked offline; integration execution remains
pending. No database-security or release approval is implied. The original
findings and commands below are retained as a historical snapshot, not current
test results or current fixture descriptions.

Reinspection confirmed the requested branch/base, no staged changes, and the
previous nine dirty paths. Both migrations, local configuration, catalog review
SQL and pgTAP SQL were reread; none was changed by this remediation.

| Finding | Before | After / remaining limit |
| --- | --- | --- |
| F1: internal definer seeder | 001 allows an arbitrary target parameter; the reported inline caller check in 002 was incorrect | Neither migration contains a seeder `auth.uid()` check. 002 relies on API EXECUTE denial, trusted postgres ownership, trusted search paths and the Auth-trigger execution chain. New static tests cover these controls and reject removed revocations/owner checks or API regrants. Installation remains unverified. |
| F2: local-test safety | Generic settings could select a hosted target; default transports could follow redirects/proxies | Explicit opt-in and dedicated local settings are required. Any configured hosted/non-loopback URL fails before user creation. Numeric loopback-only URL validation, disabled proxies and redirects, and a scoped backend/JWKS transport guard are implemented. Offline mocks verify rejection before transport. |
| F3: category setup | Authenticated INSERT was required for fixtures; category write success was expected | Fixtures read each synthetic user's signup-seeded default Food category and verify its owner/type/default flag. Category tests expect HTTP 403 for own/cross-user writes, retain cross-user read isolation, and check names remain unchanged. Transaction/budget ownership tests remain. No grant/policy was weakened. |
| F4: runtime assurance | Catalog/source checks cannot prove behavioral security | Unchanged limitation. No SQL, signup, HTTP integration, JWT verification or pgTAP execution occurred. |
| F5: static policy lint | Per-table/per-operation source lint existed | Retained and rerun. New independent expected-operation checks reject coordinated grant/policy reductions that the relational lint alone could accept. |

### Local harness contract

The shared `backend/tests/local_supabase_safety.py` imports only the standard
library and does not read the environment itself. Fixtures pass configuration
to it when a future integration run is explicitly requested:

- Require `TRAKORIA_RUN_LOCAL_SUPABASE_TESTS=1` plus
  `LOCAL_SUPABASE_URL`, `LOCAL_SUPABASE_ANON_KEY` and
  `LOCAL_SUPABASE_SERVICE_ROLE_KEY`. Generic keys are never selected as fallbacks.
- Validate both a configured generic `SUPABASE_URL` and the dedicated local URL
  before checking opt-in/key completeness. A hosted generic URL cannot be hidden
  behind valid local settings. Unsafe configuration fails; absent opt-in with no
  unsafe destination skips without mutation; incomplete opted-in settings fail.
- Accept HTTP(S) literal loopback IPs with explicit ports only, such as
  `http://127.0.0.1:56000` or `http://[::1]:56000`. Hostnames including `localhost`
  are deliberately rejected to avoid DNS/hosts-file ambiguity. Reject URL
  credentials, base paths/queries, malformed ports and ambiguous IP spellings.
- The helper transport validates each request, uses an empty proxy handler and
  refuses redirects. The module guard also restricts requests.Session and urllib
  JWKS calls to the validated origin, disables environment proxies and redirects,
  and restores patches after teardown. Both mutating-user fixtures explicitly
  depend on this guard; the second integration module imports it too.
- Connectivity failure after opt-in fails instead of silently skipping. Signup
  IDs are registered before signin so teardown can attempt cleanup after partial
  setup. Keys and bearer tokens are excluded from settings/user repr output.

A numeric loopback address cannot prove that its listener is a disposable
database or detect a deliberately configured tunnel. Use a disposable local
stack with local-only test keys. No real configuration, credential values or
`.env` files were read by the offline tests, which use synthetic dictionaries,
mock transports and AST-extracted fixture functions. Future pytest collection
still imports the existing backend conftest/application and may load dotenv;
those imports were not exercised here. This task did not modify application
transport or permission code.

### Remediation validation actually executed

All commands ran in the designated worktree using the default `python`.

| Exact command | Exit | Actual result |
| --- | --- | --- |
| `python -B -m unittest discover -s supabase/tests -p test_local_supabase_safety.py -v` | 0 | Final: 18 passed, 0 failed, 0 skipped in 0.029s. Earlier 16-test iteration also passed; do not add it to the total. Socket connections are blocked; HTTP transports are mocked. |
| `python -B -m unittest discover -s supabase/tests -p test_foundation_security_contracts.py -v` | 0 | 12 passed, 0 failed, 0 skipped in 0.022s. SQL-source contracts and negative source mutations only. |
| `python -B -m unittest discover -s supabase/tests -p test_grants_policy_contracts.py -v` | 0 | 11 passed, 0 failed, 0 skipped in 0.011s. |
| `$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = '1'; python -B -m pytest supabase/tests -q -p no:cacheprovider --confcutdir=supabase/tests --tb=short` | 1 | `No module named pytest`; no tests collected/executed. No full pytest suite passed. |
| `git diff --check` | 0 | No whitespace errors; existing checklist LF-to-CRLF advisory only. |

There are **41 distinct passing offline tests** across the three modules.
Mocked HTTP 403 responses check the integration assertion logic, not actual
PostgREST denial. The seeder tests verify source assertions, not effective live
privileges. The SQL audit and eight pgTAP assertions remain unexecuted and retain
the coverage limitations recorded in F4.

### Remediation file and Git scope

Changed the two backend integration modules, added the shared local safety
helper, added `test_local_supabase_safety.py` and
`test_foundation_security_contracts.py`, updated this report, and appended a
remediation subsection only to the existing T-010.3 development-log section.
Added a follow-up notice to `SUPABASE_DATA_API_GRANTS_AUDIT.md` to distinguish its
historical results from this remediation.
The unchanged 11-test policy-contract module and incoming grants lint remain.
No migration, Supabase config, SQL audit/pgTAP, production code, other worktree,
staging area or Git history was modified.

The final working tree has five modified tracked files (including the incoming
checklist/config changes) and nine untracked files, fourteen paths total. The
tracked diff is 142 insertions and 108 deletions; untracked content is excluded
from that statistic. The staging area is empty. Hash checks confirmed that
001/002 and configuration match the starting bytes and the original development
log remains an exact prefix. Five changed/new Python files parsed successfully
without importing the integration modules. Full runtime verification still requires separately
authorized local PG17 migration/pgTAP and synthetic-user integration execution;
hosted installation, role/ACL drift and hosted isolation remain unknown.

Files edited or added by this remediation:

- `backend/tests/local_supabase_safety.py` (new shared boundary).
- `backend/tests/test_supabase_rls_integration.py` (guarded configuration and
  transport, seeded categories, denied category writes and partial-setup tracking).
- `backend/tests/test_secure_financial_local_integration.py` (guard dependency
  and partial-setup tracking).
- `supabase/tests/test_local_supabase_safety.py` (new offline safety/fixture tests).
- `supabase/tests/test_foundation_security_contracts.py` (new source contracts).
- `docs/SUPABASE_GRANTS_RLS_SECURITY_REVIEW.md` (current before/after report).
- `docs/SUPABASE_DATA_API_GRANTS_AUDIT.md` (historical-results follow-up notice).
- `docs/progress/DEVELOPMENT_LOG.md` (T-010.3 subsection appended only).

## Initial audit executive assessment (historical)

**Verdict: FINDINGS REQUIRE FIXES.** The static review is complete. The complete
001 → 002 source expresses the intended ordinary-user permissions and owner
policies; no missing required authenticated grant or explicit anonymous
financial-table grant was found in that chain. This is not a hosted-security
approval. The integration harness needs target-safety and expectation fixes
before reuse, and runtime verification remains outstanding by instruction.

No services, migrations, database queries, hosted connections, permission changes,
credential inspection, commits, pushes or deployments were performed. Only audit
documentation and static tests were edited. Public vendor documentation was read;
this did not involve connecting to a Supabase project.

The starting tree was already dirty: tracked modifications to the migration
checklist, development log and local configuration, plus untracked grants audit,
catalog SQL review, pgTAP and Python grants-test files. Those are earlier work,
not changes made by this review. Both migrations and all SQL review/pgTAP files
were left unchanged. The development log and configuration were left unchanged.

## Prioritized findings

### F1 — High, conditional: 001 alone exposes an unguarded definer seeder

**Evidence:** `supabase/migrations/001_initial_schema.sql:156` defines
`public.create_default_categories_for_user(uuid)` as SECURITY DEFINER with an
arbitrary target ID, `search_path = public`, and no caller-ownership check or
EXECUTE revocation. Its table references are qualified; the search-path setting
is a hardening concern, not proof of a separate exploitable name collision.
001 also retains category write policies at lines 207–219 and has no explicit
table ACL contract. The postgres owner requirement is enforced only by 002.

**Impact:** With the usual PUBLIC function EXECUTE default and schema access,
an API caller could invoke the seeder for another existing user and cause default
category insertion using the function owner's privileges. This is a bounded
cross-user write, not evidence of arbitrary SQL or financial-row disclosure.
Actual reachability depends on the installed ownership, ACLs and exposed schema.
001's category writes can also permit owner category-type changes inconsistent
with existing child rows, since its child guards do not run on category updates.

**Resolution in source:** 002 lines 80–139 replace the helper, constrain all five
search paths, and revoke effective internal EXECUTE from API/service roles.
Lines 169–188 remove category writes and restrict remaining policies to
authenticated. Final effective-ACL assertions fail rather than accept inherited
unexpected access. This finding is addressed by the full source chain, but
installation is unverified. Do not release traffic against 001 alone; reconcile
history/definitions and use the existing coordinated containment checklist before
any separately approved application. Do not change the historical migration.

PostgreSQL documents default PUBLIC EXECUTE and recommends revoking it in the
creation transaction; its definer guidance also calls for trusted search paths:
[CREATE FUNCTION, PostgreSQL 17](https://www.postgresql.org/docs/17/sql-createfunction.html).
The checklist's separate-file transaction behavior was historically source
reviewed; the actual CLI binary/runner was not validated in this review.

### F2 — High, operational: “local” live tests accept a hosted target

**Evidence:** `backend/tests/test_supabase_rls_integration.py:44` prefers generic
`SUPABASE_URL` and keys over `LOCAL_SUPABASE_*`, without validating a disposable
local destination. `_create_user` performs signup/signin; `rls_users` at line 216
deletes fixture financial rows and Auth users using service-role credentials.
`backend/tests/test_secure_financial_local_integration.py:6` imports the same
fixture and helpers. These are executable mutation paths, not static checks.

**Impact:** A routine test run in a configured environment can create and remove
synthetic records on a hosted project without deliberate target authorization.
The fixture's name and network-error skips do not enforce isolation. No evidence
was obtained that this occurred. `pytest.ini:2` discovers these modules by default.

**Recommendation:** Before running them, require explicit local-test opt-in and
dedicated local settings, validate an approved disposable endpoint, and prevent
HTTP redirects from escaping it. Keep hosted credentials out of the harness.
Do not alter production permissions to accommodate tests. Harness changes are
left for a separately scoped integration-test fix; this review changes static
tests/documentation only.

### F3 — Medium: integration fixtures still implement the 001 category contract

**Evidence:** `owned_expense_categories` at
`backend/tests/test_supabase_rls_integration.py:242` and
`test_categories_rls_enforces_cross_user_ownership` at line 271 call `_insert`
as an authenticated user. `_insert` requires HTTP 201. The category test also
expects successful category PATCH/DELETE requests. In contrast, 002 lines
145–148 grant categories SELECT only, and lines 169–171 drop its write policies.

**Impact:** Against the intended final schema, positive category setup fails,
blocking transaction/budget isolation tests before their meaningful assertions.
Passing these tests against a permissive schema would not validate 002.

**Recommendation:** Select signup-seeded categories belonging to each synthetic
user; assert category writes are denied, and retain two-user transaction/budget
CRUD and owner-reassignment rejection cases. Add anon requests and denied seeder
RPC cases. Handle partially created fixture users reliably during setup failure.
Do not restore category INSERT to make legacy expectations pass. Not executed or
modified in this static-only task.

### F4 — Medium, assurance gap: catalog checks are useful but incomplete

**Evidence:** `supabase/tests/data_api_grants.test.sql` declares eight assertions:
RLS enablement, public schema USAGE, effective anon/authenticated table and column
rights, policy count/owner expressions, and five-function EXECUTE denial. It does
not exercise signup, triggers, writes, two JWT identities, or PostgREST. Policy
checks compare deparsed text and total counts rather than an exact per-table,
per-command policy inventory. The five named signatures do not inventory extra
overloads/functions. It creates the pgTAP extension inside a rollback transaction,
so “catalog-only” describes its assertions, not an entirely read-only SQL file.

`supabase/review/data_api_grants_audit.sql` is SELECT-only and does not read
financial rows. It reports effective rights, policies and relation inventory, but
omits role membership/SET escalation, object owners, trusted postgres execution,
Auth dependency privileges and general function/overload inventory. Function and
column result sets omit missing roles; missing results must never mean success.
It includes no pre-migration service-role baseline comparison. Its MAINTAIN
queries require PG17, so confirm server version first in an authorized session.

**Impact:** Matching its output alone cannot establish the entire security
boundary. 002's preconditions/final assertions cover several of these concerns
at migration time; they do not detect subsequent drift. No runtime defect is
proven by this coverage gap.

**Recommendation:** Combine future authorized catalog review with the checklist's
ownership/Auth/membership/baseline checks and an exact expected-object inventory;
then use a disposable PG17 database for synthetic signup and two-user/anon
behavioral tests. All eight pgTAP assertions remain unexecuted here.

### F5 — Low, fixed: future-table source lint did not bind owner checks to operations

**Evidence:** The incoming `supabase/tests/test_data_api_grants.py` accepted any
policy on the table and any `auth.uid()` occurrence anywhere in the migration.
It ignored granted operation names. An unrelated table's owner check could
satisfy the contract while the new table had an unsafe policy.

**Change:** Added `test_grants_policy_contracts.py` with dependency-free unittest
coverage and a shared source checker. The pytest creation check now uses it.
It binds table grants, policy commands, authenticated role, USING and WITH CHECK;
applies the repository's CREATE/ALTER/DROP policy sequence; checks the full chain
and creation-file bundling with the explicit historical 001/002 exception; and
rejects broad owner checks, wrong-table checks/grants, wrong commands, missing
WITH CHECK, public policies and disabled RLS. Eleven tests passed.

**Limit:** This supports the repository's unquoted, normalized SQL style and 002's
complete ALTER POLICY restatements. It is deliberately conservative, not a SQL
parser or general effective-ACL evaluator. Dynamic SQL, quoted names, role
inheritance, later ACL revocations and arbitrary future DDL need review. A
passing source lint cannot establish executable SQL or runtime security.

## Effective source contract after successful 001 → 002

| Object | authenticated | anon | RLS/policy boundary |
| --- | --- | --- | --- |
| `public.categories` | SELECT | No table/column privileges expected | `categories_select_own` TO authenticated, USING owner equality; three write policies dropped |
| `public.transactions` | SELECT, INSERT, UPDATE, DELETE | None expected | `transactions_{select,insert,update,delete}_own`; USING for read/update/delete, WITH CHECK for insert/update |
| `public.budgets` | SELECT, INSERT, UPDATE, DELETE | None expected | `budgets_{select,insert,update,delete}_own`; same owner clauses |

All owner clauses compare `user_id = auth.uid()`. An absent identity does not
satisfy that equality. 002 grants public schema USAGE to authenticated. Ordinary
roles must have no TRUNCATE, REFERENCES, TRIGGER or MAINTAIN privileges, including
unexpected column/inherited rights. Migration assertions check the expected
effective table/column matrix. RLS is enabled without FORCE; table owners and
BYPASSRLS administrators are trusted, not ordinary-user isolation subjects.

`set_updated_at()`, `ensure_owned_category_matches_transaction()` and
`ensure_owned_category_matches_budget()` are SECURITY INVOKER after 002. The
guards read qualified categories and reject owner/type mismatches.
`create_default_categories_for_user(uuid)` and `handle_new_auth_user()` are
postgres-owned SECURITY DEFINER functions. All five use
`pg_catalog, pg_temp`; all five deny direct EXECUTE to PUBLIC, anon,
authenticated, authenticator and service_role, with explicit postgres execution.
The Auth trigger calls the handler, then the helper; trigger execution and signup
under actual platform roles still need runtime validation.

002 snapshots service_role table/column privileges before revocation and asserts
equivalence after restoration, including PUBLIC-derived rights. It preserves
what existed; it does not prove that the previous administrative access was
minimal or sufficient. BYPASSRLS is an explicit service-role prerequisite.

Only 001 and 002 are runnable migrations. The all-user backfill draft remains
outside discovery; its preview is aggregate read-only SQL. The snippet lists
relations/policies. No application views, sequences or custom RPC endpoints are
defined in the migrations. UUID defaults require no application sequence grants.
`pgcrypto` extension objects and Supabase-managed schemas remain platform
dependencies; they were not exhaustively audited as application functions.

`backend/postgres/financial.py:54` forwards the public API key plus the user's
bearer JWT, not the service-role key, for financial PostgREST requests. Local API
schemas include public and graphql_public; configuration alone does not prove
hosted exposure/ACLs. The incoming local `auto_expose_new_tables = false` setting
is unmodified here. [Supabase's announcement](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
confirms that the October 30 change concerns new objects; it does not revoke
existing table grants. RLS policies themselves do not grant table access.

## Executed checks and historical claims

Commands below ran from this designated worktree using PowerShell. `python` is
`C:\Users\Vishal\AppData\Local\Programs\Python\Python311\python.exe`.

| Exact command | Exit | Actual result |
| --- | --- | --- |
| `python -B -m unittest discover -s supabase/tests -p test_grants_policy_contracts.py -v` | 0 | Final run: 11 passed, 0 failed, 0 skipped, 0.014s. Earlier nine-test iteration: 9 passed in 0.006s. Do not add iterations together. |
| `$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = '1'; python -B -m pytest supabase/tests -q -p no:cacheprovider --confcutdir=supabase/tests --tb=short` | 1 | `No module named pytest`; 0 tests collected/executed, not pytest skips. |
| `python -B -c "import sys, pytest; print(sys.version.split()[0]); print('pytest', pytest.__version__)"` | 1 | pytest absent from default Python. |
| `& 'C:\Users\Vishal\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe' -B -c "import sys, pytest; print(sys.version.split()[0]); print('pytest', pytest.__version__)"` | 1 | pytest absent from bundled Python too. |
| `python -B -m pip cache list pytest` | 0 | No locally built wheels cached; no installation or download attempted. |
| `git diff --check` | 0 | No whitespace errors; existing checklist has Git's LF-to-CRLF advisory. |

The worktree has no `backend/.venv/Scripts/python.exe`. The prior audit's
26-passed migration suite, 12-passed foundation suite and Docker named-pipe
failure are historical claims, not results reproduced here. No Docker availability
probe or service command was issued. The foundation tests primarily check 001
source text, not the final 002 contract. Socket-blocking pytest fixtures help
constrain tests after setup, but are not database verification. The new unittest
module imports only standard-library source-processing/test modules and never
imports backend conftest/application code. No environment/credential files were
read. Default pytest discovery excludes the Supabase static directory, so its
explicit command remains necessary.

The checklist's previously supplied PG17.11/catalog/history conclusions and older
development-log live-test claims could not be reconfirmed. They do not establish
the present hosted project's version, migration ledger, grants or data isolation.

## Changes, Git summary and remaining work

Changes made by this review:

- Added this report to supersede historical validation claims for this run.
- Added `supabase/tests/test_grants_policy_contracts.py` for stronger offline
  table/operation policy checks and mutation regression cases.
- Updated the already-untracked `supabase/tests/test_data_api_grants.py` to reuse
  those checks instead of migration-wide substring assertions.

Final Git status retains the starting three tracked modifications and four
untracked artifacts, plus the two new files above (nine paths total). The only
tracked diff remains the incoming 38 insertions/1 deletion across the checklist,
development log and configuration; ordinary `git diff --stat` omits untracked
files, including this review's changes. Nothing was staged. Migration raw SHA256s
remain `6CE738D7213CCC99ED7A6B1E487DCA1817680ECB34ED7D623849829CB1159FBE`
(001) and `035F2C29E03DB1B7EEE01ED182DA06BFF319EFEFFD1AE3FAE75C253D1F656AC5`
(002). The incoming development-log bytes were preserved exactly.

Outstanding: fix F2/F3 before using the live harness, install approved test
dependencies separately to rerun the full offline pytest suite, and obtain
separate authorization for disposable local PG17 reset/pgTAP/behavioral tests and
hosted catalog validation. SQL syntax, migration transaction/ACL behavior, signup
and trigger execution, actual role/ownership drift, JWT mapping, Data API/GraphQL
exposure and hosted cross-user/anonymous denial all remain unverified. No
production permission change is justified by this static review alone.

## Additional offline verification command

The following exact PowerShell command exited 0. It verified five preserved
incoming-file hashes, parsed both edited Python sources without importing them,
validated two non-secret TOML settings, and checked whitespace in the three
review-edited files. These are successful assertions, not additional test cases
or runtime database evidence.

```powershell
@'
import ast
import hashlib
from pathlib import Path
import tomllib
root = Path.cwd()
expected = {
    'supabase/migrations/001_initial_schema.sql': '6CE738D7213CCC99ED7A6B1E487DCA1817680ECB34ED7D623849829CB1159FBE',
    'supabase/migrations/002_foundation_hardening.sql': '035F2C29E03DB1B7EEE01ED182DA06BFF319EFEFFD1AE3FAE75C253D1F656AC5',
    'docs/progress/DEVELOPMENT_LOG.md': 'F324E18EE6440C451506DA50D49F38F8C55BF110CD2DDFE708C7EDC20B1FCE9A',
    'supabase/config.toml': 'C6B0AB83F405AD588FAE06B1CB88B008768D874677D1AD9FBEB0B4701F2A25CA',
    'docs/SUPABASE_MIGRATION_CHECKLIST.md': '923F26304055A144B05BA22E151CB6062F73D21FEE02BF7D86877B07D41AECD0',
}
for name, digest in expected.items():
    assert hashlib.sha256((root / name).read_bytes()).hexdigest().upper() == digest, name
for name in ('test_grants_policy_contracts.py', 'test_data_api_grants.py'):
    ast.parse((root / 'supabase/tests' / name).read_text(encoding='utf-8'))
config = tomllib.loads((root / 'supabase/config.toml').read_text(encoding='utf-8'))
assert config['api']['auto_expose_new_tables'] is False
assert config['db']['major_version'] == 17
for name in ('docs/SUPABASE_GRANTS_RLS_SECURITY_REVIEW.md', 'supabase/tests/test_grants_policy_contracts.py', 'supabase/tests/test_data_api_grants.py'):
    assert all(line == line.rstrip() for line in (root / name).read_text(encoding='utf-8').splitlines()), name
print('PASS: five incoming file hashes preserved; two Python sources parse; PG17/explicit-grant TOML contract; edited-file whitespace')
'@ | python -B -
```
