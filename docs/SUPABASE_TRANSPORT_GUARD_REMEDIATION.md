# Supabase diagnostic transport remediation — 2026-10-22

**Outcome: ready for further serial, mock-only compatibility testing.** Real
transport is disabled, including loopback. No safe-real-network mode is claimed.
The T-012 compatibility candidate is prepared only in the audit worktree; it has
not been copied or integrated into main. No database-security approval is implied.

## Fresh snapshot and preservation

The machine-readable [starting snapshot](SUPABASE_TRANSPORT_REMEDIATION_SNAPSHOT.json)
records both checkouts' branch, HEAD, staged paths, exact dirty status, tracked
and untracked inventories, and selected preservation hashes. It contains Git
metadata and hashes, not environment values, credentials or financial records.

- Audit: `C:\Yash Personal\Trakoria-worktrees\grants-audit`, branch
  `codex/supabase-grants-audit`, HEAD
  `df0365d4d91a79978d89a62c2a01ac433e51678c`; initially **15 dirty paths**
  (5 modified tracked / 10 untracked), no staged changes.
- Target: `C:\Yash Personal\Trakoria`, branch `main`, same HEAD; the recorded
  fresh snapshot has **46 dirty paths** (20 modified / 26 untracked), no staged
  changes. The earlier review's 42-path count was stale. Handover files appeared
  between the first status read and the recorded snapshot; they were left alone.
- Only this audit worktree was edited. Neither target test code nor production
  authentication/latency code was copied, modified or run. Existing log, SQL and
  Supabase config changes were preserved, not reset. No shared log was edited.

## R1 root cause and exact fix

Installed PyJWT 2.15.1's `PyJWKClient.fetch_data` constructs a Request, calls
`urllib.request.build_opener`, then `opener.open`. The old fixture patched only
`urllib.request.urlopen` and requests.Session.request. PyJWT therefore bypassed
that patch and could construct a default environment-proxy handler. PyJWT's own
redirect handler did not solve proxy selection or enforce the approved origin.

The inspected requests path also includes Session.send → HTTPAdapter.send →
urllib3 connection handling → HTTP/socket connection/send. The new
`diagnostic_transport_guard` in `backend/tests/local_supabase_safety.py` covers
the actual opener class boundary plus urlopen, requests Session.send and adapter
send, with socket/DNS/HTTP fallbacks disabled. It does not forward any of those
dispatch calls to real HTTP transport.

The diagnostic's contract is deliberately narrower than a real integration test:

1. A trusted test explicitly approves one literal-loopback HTTP(S) origin with
   an explicit port. Every supported dispatch validates scheme, host and port.
   Requests must not contain userinfo, non-loopback hosts, mismatched Host headers
   or proxy headers. urllib Request.host/type, has_proxy and tunnel-host state
   must agree with the validated destination; a modified effective host/port is
   rejected before dispatch.
2. Nonempty proxy mappings on prebuilt/new/cached urllib openers are rejected.
   Custom opener handlers are not executed by the guarded dispatch. Explicit
   requests/session/adapter proxy settings are rejected. Requests environment
   proxy/netrc use is disabled while preparing the synthetic request, and its
   prior trust_env value is restored in finally. An environment proxy cannot
   cause PyJWT to route externally: its opener is rejected before the mock.
3. All redirect responses are rejected and closed, including same-origin ones.
   No redirect is followed. This conservative policy includes external hosts,
   scheme changes and another loopback port.
4. The only successful dispatch is an explicitly injected trusted mock callback.
   Without one, `DIAGNOSTIC_IO_DISABLED` is raised even for an approved local
   origin. `open_local_request` is also disabled outside this diagnostic scope.
   The integration fixture uses the guard without mocks, so it cannot provision
   users or contact a server even if its local opt-in flag is set.
5. Socket create_connection/getaddrinfo, connect/connect_ex, send/sendall/sendto
   (sendmsg where available), and HTTP(S) connection/send fallbacks are disabled
   while the guard is active. These are defense in depth for normal supported
   library call paths, not an authorization to invoke raw network code.
6. Error text uses fixed rejection codes and never interpolates a URL, key,
   proxy configuration or underlying exception message. The guard emits no
   logging/telemetry. Mock exceptions and BaseException cancellations propagate;
   PyJWT retains its own original error wrapping/cause behavior. Context patches
   and state are restored on normal exit, error and cancellation.

## R2 configuration/error compatibility fix

The main/T-012 test module expects `hosted targets are forbidden`, while the
audit error previously used a different sentence. Its no-opt-in test also left
URL settings inherited, conflicting with the stricter audit rule: an unsafe URL
fails before the opt-in check. The security rule remains unchanged.

The audit error now provides stable `LOCAL_TARGET_REJECTED` text and retains the
legacy phrase. A candidate `backend/tests/test_local_supabase_safety.py` was
created **only here** to reconcile the documented overlapping path. It preserves
the original opt-in and two hosted/spoofed-host rejection intentions, but replaces
the environment mapping with an empty synthetic dictionary per test. It never
reads or copies inherited credentials. It adds generic/local unsafe URLs without
opt-in, complete dedicated local selection, missing-setting rejection despite
generic keys, and rejection of a hosted generic URL alongside valid local values.

Fixtures still select only LOCAL_SUPABASE credentials and require explicit opt-in.
Generic keys never become fallbacks. A disabled test skips only when no unsafe
destination is configured; invalid or incomplete opted-in configuration fails.
The main/T-012 file remains unchanged. This candidate and the fixture/helper
must later be reconciled as reviewed hunks under the existing ownership plan.

## Deterministic evidence and actual results

`supabase/tests/test_diagnostic_transport.py` uses the real installed PyJWT
2.15.1 and requests implementations with only mocked HTTP responses. Its autouse
fixture installs fail-on-use socket/DNS sentinels and supplies synthetic proxy
discovery; it does not inspect inherited proxy settings. Each test asserts those
real-I/O sentinels were never reached. The guard itself additionally blocks
socket/HTTP fallbacks. No HTTP server or database is involved.

Coverage includes:

- Actual PyJWT fetch_data with urlopen made unusable, proving its opener path
  reaches the injected BytesIO response and not the old single-symbol patch.
- Actual PyJWT proxy-enabled opener construction, prebuilt/cached proxy openers,
  modified Request target/Host/tunnel state and explicit requests proxies, all
  rejected before the mock transport is called.
- Disallowed hostnames/IPs/schemes/ports and userinfo, including alternate
  loopback addresses/ports, plus approved IPv4 and IPv6 synthetic origins.
- Direct requests Session.send and HTTPAdapter.send, custom opener handlers,
  redirect response rejection, no-mock denial, and raw connection/send fallbacks.
- RuntimeError, TimeoutError, requests errors and asyncio.CancelledError identity;
  PyJWT wrapping/cause preservation; cancellation unwinding; no captured logging,
  stdout or stderr, including sensitive synthetic URL/exception examples.
- T-012's candidate exercised through the real fixture __wrapped__ function,
  without importing application code or backend conftest.

All commands ran in `C:\Yash Personal\Trakoria-worktrees\grants-audit` using
the existing target virtual environment. No dependencies were installed/updated.
For each pytest command, the shell first set:

```powershell
$env:PYTEST_DISABLE_PLUGIN_AUTOLOAD = '1'
```

| Exact command after that process-only assignment | Exit | Passed | Failed | Skipped | Passing subtests |
| --- | --- | --- | --- | --- | --- |
| `& 'C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe' -B -m pytest supabase/tests/test_diagnostic_transport.py supabase/tests/test_local_supabase_safety.py backend/tests/test_local_supabase_safety.py --noconftest -q -p no:cacheprovider --tb=short` | 0 | 81 | 0 | 0 | 24 |
| `& 'C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe' -B -m pytest supabase/tests backend/tests/test_local_supabase_safety.py --noconftest -q -p no:cacheprovider --tb=short` | 0 | 130 | 0 | 0 | 33 |
| `git diff --check` | 0 | n/a | n/a | n/a | n/a |

The focused command first passed 75 cases/24 subtests (1.03s), then passed
81 cases/24 subtests (0.66s) after adding restoration/IPv6/error cases. The full
suite passed 130 cases/33 subtests in 0.68s. These runs overlap; do not sum them.
Plugin autoload, backend conftest and pytest cache writing were disabled; `-B`
prevented bytecode writes. Neither integration module was collected as a test
module. Importing its fixture for the candidate invokes no endpoint or service.
The old grants/policy/ownership tests are included in the full offline result.

## Exact scope of this remediation

Edited existing audit-owned files:

- `backend/tests/local_supabase_safety.py`: mock-only dispatch guard, effective
  destination/proxy/redirect checks, disabled fallbacks and compatible fixed errors.
- `backend/tests/test_supabase_rls_integration.py`: replace incomplete transport
  patch with the no-real-I/O diagnostic scope; leave category/ownership logic intact.
- `supabase/tests/test_local_supabase_safety.py`: align assertions with mock-only
  dispatch, explicit proxy rejection and restoration of session trust state.
- `docs/SUPABASE_GRANTS_RLS_INTEGRATION_REVIEW.md` and
  `docs/SUPABASE_GRANTS_RLS_SECURITY_REVIEW.md`: follow-up notices superseding the
  historical complete-JWKS-guard claims and pointing to current evidence.

Added files:

- `backend/tests/test_local_supabase_safety.py`: isolated T-012 compatibility
  candidate at the documented conflicting path, only in the audit worktree.
- `supabase/tests/test_diagnostic_transport.py`: installed-library transport and
  failure/cancellation/no-telemetry regressions.
- `docs/SUPABASE_TRANSPORT_REMEDIATION_SNAPSHOT.json`: exact initial metadata.
- `docs/SUPABASE_TRANSPORT_GUARD_REMEDIATION.md`: this report.

No production application code, migrations, Supabase config, SQL review/pgTAP,
latency diagnostic or shared development-log content was modified. Nothing was
staged, committed, copied to another checkout, integrated, pushed or deployed.

The snapshot JSON also records final verification. Audit status: **19 dirty
paths**, 5 modified tracked / 14 untracked, empty staging area, unchanged branch
and HEAD. Target status: **47 dirty paths**, 20 modified / 27 untracked, empty
staging area and unchanged branch/HEAD; another handover artifact appeared
concurrently after the 46-path starting snapshot. All selected target hashes
match the starting snapshot, including both integration/safety-test files and
the shared log. Audit migrations, config, shared log and the route-integration
fixture also match their starting hashes. Only the shared RLS fixture changed
among those selected audit files, as intended. Exact status paths, inventories
and comparisons are in the JSON; preserve concurrent artifacts during any later
integration review. New untracked content is not included in Git's ordinary
tracked diff statistic.

## Limitations and next boundary

This is a scoped, serial, trusted-Python test harness, not an OS sandbox. Patches
are process-global even though the origin token is context-local. Do not run it
concurrently with unrelated threads/tests or execute untrusted/native/subprocess
network code. A retained native socket primitive, a subprocess or deliberate
monkeypatch reversal is outside its security model. Because a universal
in-process real-network guarantee cannot be established, **real diagnostic
transport remains unconditionally disabled**; no approval flag enables it.
Trusted mocks must not spawn workers or perform external work themselves.

PyJWT may include its original transport exception text in its raised exception;
the diagnostic deliberately preserves that exception behavior. It does not log
or transmit it, and tests verify empty telemetry/stdout/stderr. Future reporting
must use fixed codes, not stringify those exceptions or request objects.

The audit candidate is safe for further offline compatibility tests within the
stated boundary. It is not a live database integration harness. Re-enabling a
disposable stack requires a separate reviewed architecture/authorization and
external network isolation, not removal of this guard to make tests pass.
PostgreSQL SQL execution, actual signup/trigger/JWT validation, hosted ACLs,
two-user/anonymous financial isolation and the prospective combined main
checkout remain unverified. No runtime permission change is justified here.
