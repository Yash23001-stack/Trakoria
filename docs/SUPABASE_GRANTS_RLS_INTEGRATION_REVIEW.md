# Supabase grants/RLS integration reconciliation — 2026-10-22

## Remediation follow-up (supersedes the earlier transport claims)

R1 now has a **mock-only** diagnostic guard at the actual PyJWT opener boundary,
requests dispatch and socket fallbacks. All real transport is disabled, including
loopback. R2 has an isolated compatibility candidate in this worktree's
`backend/tests/test_local_supabase_safety.py`; the main/T-012 copy was not changed.
Current validation: **130 passed, 33 subtests passed**, zero failures/skips.
See [the remediation report](SUPABASE_TRANSPORT_GUARD_REMEDIATION.md) for exact
commands, preservation evidence and limitations. This permits further serial
offline compatibility testing, not database integration or production release.
The reconciliation below is retained as historical evidence and a future hunk
plan. Its real-transport assumptions must not be reused.

**Recommendation: FINDINGS REQUIRE FIXES.** The offline source suite passes, but
the installed PyJWT transport bypasses the claimed JWKS guard, and the target
has incompatible T-012 fixture tests. Prepare a coordinated test-only patch after
resolving those findings. No integration, code fix or target write occurred here.

## Verified source and target

| Checkout | Branch | HEAD | Starting working-tree state |
| --- | --- | --- | --- |
| `C:\Yash Personal\Trakoria-worktrees\grants-audit` | `codex/supabase-grants-audit` | `df0365d4d91a79978d89a62c2a01ac433e51678c` | 5 modified tracked, 9 untracked; nothing staged |
| `C:\Yash Personal\Trakoria` | `main` | Same commit | 20 modified tracked, 19 untracked; nothing staged |

The primary checkout is the intended candidate target, based on its verified
location, branch and existing T-012 changes. Its log attributes the overlapping
fixture and backend safety tests to T-012. No individual owner is inferred.
Integration must not override that workstream's changes without reconciliation.
Other worktrees were identified using Git metadata; no changes were made to them.

Only this review document was added by this reconciliation. Existing source
documents, code, migrations, configuration, shared log and latency diagnostics
were not edited. The source therefore ends with 15 dirty paths, including this
new report. During final verification, three new target handover JSON artifacts
appeared concurrently, bringing its count to 42 paths (20 modified, 22 untracked).
Their content and ownership were not inspected; they are outside this plan.
Neither checkout's branch/HEAD changed. No target write was performed by this
review. The source tracked diff remains
142 insertions / 108 deletions across five files; untracked content is excluded.

## Findings and required reconciliation

### R1 — High: installed JWKS transport bypasses the fixture guard

`backend/tests/test_supabase_rls_integration.py:44` patches
`urllib.request.urlopen` and `requests.sessions.Session.request`. The latter is
origin-restricted, proxy-disabled and redirect-disabled. The former does not
cover the actual installed JWKS transport.

The target virtual environment contains PyJWT **2.15.1**. Its
`backend/.venv/Lib/site-packages/jwt/jwks_client.py:162` creates a Request, builds
an opener at line 166 and calls `opener.open` at line 167. It does not call
`urlopen`. The opener contains PyJWT's own no-redirect handler, but does not
supply an empty ProxyHandler, so an environment proxy can be used. This means the
fixture's asserted JWKS origin/proxy boundary is incomplete, even though the
configured issuer URL is loopback. No actual external request was observed.

A synthetic offline probe used the installed PyJWKClient, replaced the actual
opener's transport with BytesIO, injected a synthetic proxy mapping, blocked
sockets, and made the patched `urlopen` raise if called. Result, exit 0:

```json
{"PyJWT":"2.15.1","urlopen_calls":0,"proxy_handler_active":true,"mock_open_calls":1,"real_http_calls":0}
```

**Required fix before integration:** guard the actual JWKS opener boundary in
test scope with the selected origin, explicit no-proxy transport and denied
redirects. Add an offline regression using the installed PyJWKClient with
synthetic proxy settings and forbidden real sockets. Preserve JWT validation and
JWKS-cache semantics; coordinate with T-012's cache-test owner. No production
authentication or latency-diagnostic edit is proposed. The existing helper mocks
and fixture-dependency AST checks do not test this installed dependency path.

### R2 — Medium: the target's safety tests conflict with the proposed fixture

Target `backend/tests/test_supabase_rls_integration.py:44` already adds explicit
opt-in and a hostname allowlist, but retains generic URL/key fallbacks, permits
`localhost`, and has no equivalent transport guard or seeded-category changes.

Target `backend/tests/test_local_supabase_safety.py:15` expects the exact error
pattern `hosted targets are forbidden`. The audit helper emits a different
message, so its two parameterized hosted-target cases need adapting. The target
test at line 5 removes opt-in and expects a skip without isolating URL settings.
The audit contract instead rejects an unsafe configured URL before opt-in;
therefore that test becomes environment-dependent unless its settings are
explicitly synthetic and isolated. These are source-level incompatibilities;
the prospective combined backend suite was not executed.

**Required reconciliation:** retain the intent of T-012's tests, update them to
the agreed strict contract, isolate generic and local URL/key settings, and
cover hosted-without-opt-in, complete/missing local settings and generic-key
non-selection. Keep unsafe configuration a failure; reserve skip for absent
opt-in with no unsafe destination. Do not replace the target test module or
silently retain the weaker fallback.

### R3 — Integration dependency: fixture changes must be applied together

The audit `_create_user` now requires a `created_users` registry and records the
signup ID before signin. Both `rls_users` and `secure_route_users` depend on
`local_network_guard` and pass the registry. Applying only the shared fixture
would leave the target route fixture with an incompatible call signature.
The helper, both integration modules, target safety-test reconciliation and
offline safety tests form one reviewable test-only bundle.

### Verified contracts and limits

- Opt-in is exactly `TRAKORIA_RUN_LOCAL_SUPABASE_TESTS=1`. Only dedicated
  LOCAL_SUPABASE URL/keys are selected. Generic and local URL destinations are
  validated before opt-in/key completeness; generic credentials are not used.
- URL validation accepts only HTTP(S) literal loopback IPs with explicit ports,
  rejecting hostnames, embedded credentials, ambiguous IPs and non-loopback
  destinations. A local tunnel cannot be distinguished from a disposable server.
- `open_local_request` validates destinations, uses `ProxyHandler({})` and
  refuses redirects. `_http_json` calls it directly without an origin argument:
  it is loopback-restricted, while exact-origin enforcement is present in the
  requests wrapper and patched urlopen path. Normal helper URLs derive from the
  validated settings. Do not describe every helper call as independently
  enforcing the selected origin.
- Category setup reads default expense Food categories seeded at signup and
  verifies owner/type/default status. The named Food row appears in both 001
  and 002. 002 gives categories SELECT only and drops its write policies;
  expecting authenticated write denial is consistent. Signup behavior is not
  established by this source inspection or mocked HTTP 403 responses.
- 002 grants authenticated CRUD for transactions/budgets with owner USING and
  INSERT/UPDATE WITH CHECK. It asserts effective table/column ACL expectations
  and preserves the previous service-role table/column baseline.
- Neither seeder definition checks its parameter against auth.uid(). The 002
  boundary is trusted postgres ownership, SECURITY DEFINER with
  `pg_catalog, pg_temp`, qualified object references, API/service-role EXECUTE
  denial and the existing Auth-trigger path. No caller-ID guard was added.
  001 alone remains conditionally exposed; present installation is unknown.
- Static SQL lint is style-specific and not a PostgreSQL parser or an effective
  ACL evaluator. The catalog review and eight pgTAP assertions do not prove JWT,
  trigger, signup or behavioral isolation. No SQL was executed.

## Exact audit inventory and file-by-file plan

M = tracked modification; U = untracked at the start. Paths below are relative
to the verified audit checkout. Use reviewed hunks/new-file patches in a future
authorized integration; no whole-file replacement of existing target files.

| State | File | Target comparison and intended action |
| --- | --- | --- |
| M | `backend/tests/test_supabase_rls_integration.py` | Divergent T-012-owned fixture. Reconcile strict local settings, guard, seeded categories and write-denial assertions as hunks after R1/R2 are fixed. |
| M | `backend/tests/test_secure_financial_local_integration.py` | Target unchanged from base. Apply guard import/dependency and registry call changes with the shared fixture, preserving the route test body. |
| M | `docs/SUPABASE_MIGRATION_CHECKLIST.md` | Byte-identical target content. Already present; no action or duplicate addition. |
| M | `docs/progress/DEVELOPMENT_LOG.md` | Original T-010.3 text matches. Target also contains T-010.4 and T-012. Insert only the missing remediation subsection under T-010.3, before T-010.4; retain all later workstream sections. Add reconciliation results only after review. |
| M | `supabase/config.toml` | Byte-identical target content. Preserve it exactly; excluded from integration changes. |
| U | `backend/tests/local_supabase_safety.py` | Absent in target. Add the reviewed helper after resolving the actual JWKS boundary in test scope. |
| U | `docs/SUPABASE_DATA_API_GRANTS_AUDIT.md` | Existing target differs only by the follow-up/history notice and historical heading. Apply those documentation hunks, with current reconciliation link/results; no replacement. |
| U | `docs/SUPABASE_GRANTS_RLS_SECURITY_REVIEW.md` | Absent in target. Prepare a new documentation patch with historical results labeled and R1 superseding the earlier complete-JWKS-guard claim. |
| U | `supabase/review/data_api_grants_audit.sql` | Byte-identical existing untracked target file. Already present; no action; never execute as part of integration. |
| U | `supabase/tests/data_api_grants.test.sql` | Byte-identical existing untracked target file. Already present; no action; do not run pgTAP here. |
| U | `supabase/tests/test_data_api_grants.py` | Target has earlier lint. Apply helper import and per-table/per-operation check hunks; bundle with the policy-contract helper. |
| U | `supabase/tests/test_foundation_security_contracts.py` | Absent in target. Add static seeder/ownership and exact operation-contract tests. |
| U | `supabase/tests/test_grants_policy_contracts.py` | Absent in target. Add the dependency-free source helper and tests before enabling its imports. |
| U | `supabase/tests/test_local_supabase_safety.py` | Absent at this path in target. Add offline tests plus a genuine installed-PyJWT transport regression for R1. It complements the separate target backend safety-test file. |

Additional target-only reconciliation file:
`backend/tests/test_local_supabase_safety.py` — preserve its T-012 coverage and
adapt its synthetic setup/error assertions as described in R2. Its path is
different from the new Supabase-directory suite; do not overwrite either one.

Both migration texts match across checkouts. 001 is byte-identical; 002 differs
only in line endings. `test_migration_package.py` likewise matches as text with
line-ending differences. None needs a patch. Do not normalize them during this
integration. The new document you are reading is the sole reconciliation change
and may later be added as a reviewed documentation patch.

## Other target workstream inventory — preserve, do not import from this branch

The target's final snapshot has the following 42 dirty paths. Listing is metadata only; latency
diagnostic/application files were not edited. T-012 attribution comes from the
target log, not from an assumption that every dirty file belongs to this audit.

```text
 M backend/auth.py
 M backend/tests/test_supabase_rls_integration.py
 M docs/SUPABASE_MIGRATION_CHECKLIST.md
 M docs/progress/DEVELOPMENT_LOG.md
 M frontend/src/App.tsx
 M frontend/src/__tests__/auth/AuthProvider.test.tsx
 M frontend/src/__tests__/components/AuthPanel.test.tsx
 M frontend/src/__tests__/pages/AuthCallbackPage.test.tsx
 M frontend/src/__tests__/pages/PasswordRecoveryPage.test.tsx
 M frontend/src/__tests__/services/api.test.ts
 M frontend/src/auth/AuthProvider.tsx
 M frontend/src/auth/auth-context.ts
 M frontend/src/components/auth/AccountBoard.tsx
 M frontend/src/hooks/useTransactions.ts
 M frontend/src/pages/AuthCallbackPage.tsx
 M frontend/src/pages/PasswordRecoveryPage.tsx
 M frontend/src/services/api.ts
 M frontend/src/test/setup.ts
 M frontend/vite.config.js
 M supabase/config.toml
?? backend/tests/test_auth_jwks_cache.py
?? backend/tests/test_local_supabase_safety.py
?? docs/SUPABASE_DATA_API_GRANTS_AUDIT.md
?? docs/progress/handovers/2026-10-22-eod-01a163e8/full-audit-check.json
?? docs/progress/handovers/2026-10-22-eod-01a163e8/offline-checks.json
?? docs/progress/handovers/2026-10-22-eod-01a163e8/repository-snapshot.json
?? frontend/src/__tests__/auth/AuthActionRaces.test.tsx
?? frontend/src/__tests__/auth/AuthLifecycle.test.tsx
?? frontend/src/__tests__/auth/AuthRouteIntegration.test.tsx
?? frontend/src/__tests__/auth/AuthStorage.test.tsx
?? frontend/src/__tests__/auth/useAuthNavigation.test.tsx
?? frontend/src/__tests__/hooks/useTransactionsRaces.test.tsx
?? frontend/src/__tests__/pages/AuthCallbackRegression.test.tsx
?? frontend/src/__tests__/services/SupabaseRefresh.test.ts
?? frontend/src/__tests__/services/identity.test.ts
?? frontend/src/auth/useAuthNavigation.ts
?? frontend/src/auth/useBackendIdentity.ts
?? frontend/src/services/identity.ts
?? frontend/src/test/auth-fixtures.ts
?? supabase/review/data_api_grants_audit.sql
?? supabase/tests/data_api_grants.test.sql
?? supabase/tests/test_data_api_grants.py
```

## Executed validation — current results, not historical counts

All test commands below used the audit worktree as the working directory. No
backend integration module or backend conftest/application was imported by the
offline collection. No `.env` or credential value was read. Default Python's
`importlib.util.find_spec('pytest')` returned unavailable (probe exit 0), but the
target's existing virtual-environment interpreter supplies pytest. It was used
read-only with `-B`; no dependency installation was needed.

| Exact command | Exit | Result |
| --- | --- | --- |
| `python -B -m unittest discover -s supabase/tests -p test_local_supabase_safety.py -v` | 0 | 18 passed, 0 failed/skipped, 0.030s |
| `python -B -m unittest discover -s supabase/tests -p test_foundation_security_contracts.py -v` | 0 | 12 passed, 0 failed/skipped, 0.050s |
| `python -B -m unittest discover -s supabase/tests -p test_grants_policy_contracts.py -v` | 0 | 11 passed, 0 failed/skipped, 0.007s |
| `$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = '1'; & 'C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe' -B -m pytest supabase/tests -q -p no:cacheprovider --confcutdir=supabase/tests --tb=short` | 0 | 67 passed, 33 subtests passed, 0 failed/skipped, 0.49s |
| `git diff --check` (each checkout) | 0 | Passed; existing LF-to-CRLF advisories only |

The 41 unittest cases are included in the 67 pytest cases; do not sum the runs.
Neither result validates the prospective combined checkout or resolves R1.
The target's backend/latency tests were not run. The only PyJWT behavior exercised
was the synthetic mocked transport probe below, not JWT authentication.

Exact probe command, also executed from the audit worktree (exit 0):

```powershell
@'
import io
import json
import urllib.request
from unittest.mock import patch
import jwt
original_build = urllib.request.build_opener
observed = {}
def inspect_build(*handlers):
    opener = original_build(*handlers)
    observed['proxy_handler_active'] = any(
        isinstance(handler, urllib.request.ProxyHandler)
        and handler.proxies.get('http') == 'http://synthetic-proxy.invalid:9'
        for handler in opener.handlers
    )
    def fake_open(*args, **kwargs):
        observed['mock_open_calls'] = observed.get('mock_open_calls', 0) + 1
        return io.BytesIO(b'{"keys": []}')
    opener.open = fake_open
    return opener
with patch('socket.create_connection', side_effect=AssertionError('Network forbidden')), \
     patch('socket.socket.connect', side_effect=AssertionError('Network forbidden')), \
     patch('socket.socket.connect_ex', side_effect=AssertionError('Network forbidden')), \
     patch('urllib.request.getproxies', return_value={'http': 'http://synthetic-proxy.invalid:9'}), \
     patch('urllib.request.urlopen', side_effect=AssertionError('Patched urlopen called')) as guarded, \
     patch('urllib.request.build_opener', side_effect=inspect_build):
    jwt.PyJWKClient('http://127.0.0.1:56000/auth/v1/.well-known/jwks.json', cache_jwk_set=False).fetch_data()
    assert guarded.call_count == 0
    assert observed['proxy_handler_active']
    assert observed['mock_open_calls'] == 1
print(json.dumps({'PyJWT': jwt.__version__, 'urlopen_calls': guarded.call_count,
                  **observed, 'real_http_calls': 0}))
'@ | & 'C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe' -B -
```

## Controlled integration sequence and remaining verification

1. Resolve R1 in the audit test harness with a real installed-dependency offline
   regression. Agree on R2's strict settings contract with the T-012 workstream.
   Do not alter production auth/latency code, migrations or configuration.
2. Prepare the atomic test-only bundle described in R3 as reviewed hunks and new
   file patches against a fresh target snapshot. Retain existing unrelated work.
   Adapt the target backend safety tests rather than deleting their intent.
   The target changed during this review; the inventory is a snapshot, not a
   stable integration baseline. Do not absorb or overwrite concurrent handover
   files. If new overlapping changes or unclear ownership appear, stop again.
3. Reconcile documentation selectively: preserve the matching existing objects;
   insert only the T-010.3 remediation subsection and current follow-up evidence.
   Do not replace the shared log or change T-010.4/T-012/latency sections.
4. Under separate integration authorization, rerun the offline suites in the
   combined checkout using plugin-autoload-disabled, conftest-isolated pytest.
   Backend regressions require their isolated offline harness and explicit
   exclusion of both database integration modules; this review did not run them.
5. Keep release/database verification separate. An authorized disposable PG17
   run must establish SQL execution, signup seeding, trigger behavior, denied
   category writes/seeder RPC, anon denial, two-user CRUD and owner-reassignment
   rejection. Hosted catalog review must establish actual version/history,
   ownership, role membership/SET/BYPASSRLS, exact policies, effective table/column
   and function ACLs, trusted search paths, function inventory and platform Auth
   dependencies. A service-role baseline is needed to evaluate preservation.

No service startup, database request, hosted call, financial-data access, merge,
commit, push or deployment occurred. Review stops at this plan; a passing static
suite does not establish a safe JWKS transport or live PostgreSQL isolation.
