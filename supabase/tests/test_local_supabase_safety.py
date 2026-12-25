"""Offline tests using synthetic settings, mocked HTTP and source extraction.

Never import pytest integration modules, backend conftest or application code.
"""

import ast
import __future__
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch
from urllib.request import Request
import uuid

from backend.tests import local_supabase_safety as safety


ROOT = Path(__file__).resolve().parents[2]
LOCAL = "http://127.0.0.1:56000"


def synthetic_settings():
    return {
        "TRAKORIA_RUN_LOCAL_SUPABASE_TESTS": "1",
        "LOCAL_SUPABASE_URL": LOCAL,
        "LOCAL_SUPABASE_ANON_KEY": "synthetic-local-anon",
        "LOCAL_SUPABASE_SERVICE_ROLE_KEY": "synthetic-local-service",
    }


class LocalSafetyContracts(unittest.TestCase):
    def setUp(self):
        # A test regression must not open even a local connection.
        for target in ("socket.create_connection", "socket.socket.connect", "socket.socket.connect_ex"):
            blocker = patch(target, side_effect=AssertionError("Offline test attempted network access"))
            blocker.start()
            self.addCleanup(blocker.stop)

    def test_accepts_literal_ipv4_and_ipv6_loopback(self):
        for url in (LOCAL, "https://[::1]:56000/"):
            with self.subTest(url=url):
                self.assertEqual(safety.require_local_url(url, base=True), url.rstrip("/"))

    def test_rejects_hosted_nonloopback_and_ambiguous_urls(self):
        for url in (
            "https://example.supabase.co", "http://192.168.1.1:56000",
            "http://0.0.0.0:56000", "http://localhost:56000", "http://127.0.0.1.evil.test:56000",
            "http://2130706433:56000", "http://127.1:56000", "//127.0.0.1:56000",
            "file:///tmp/local", "http://127.0.0.1", "http://127.0.0.1:0",
            "http://127.0.0.1:65536", "http://[::]:56000", "http://[::ffff:127.0.0.1]:56000",
            "http://user:password@127.0.0.1:56000", "http://127.0.0.1:56000/#fragment",
            "http://127.0.0.1:56000/\n", " http://127.0.0.1:56000",
            "http://127.0.0.1:56000\\@example.test", "http://%31%32%37.0.0.1:56000",
        ):
            with self.subTest(url=url):
                with self.assertRaises(safety.LocalTestConfigurationError):
                    safety.require_local_url(url, base=True)

    def test_rejects_base_paths_and_queries(self):
        for suffix in ("/rest/v1", "?apikey=synthetic", "/#fragment"):
            with self.assertRaises(safety.LocalTestConfigurationError):
                safety.require_local_url(LOCAL + suffix, base=True)

    def test_no_opt_in_disables_tests_without_selecting_credentials(self):
        with self.assertRaises(safety.LocalTestsDisabled):
            safety.local_test_settings({})

    def test_hosted_target_fails_even_without_opt_in_or_keys(self):
        for name in ("SUPABASE_URL", "LOCAL_SUPABASE_URL"):
            with self.subTest(name=name):
                with self.assertRaises(safety.LocalTestConfigurationError) as caught:
                    safety.local_test_settings({name: "https://example.supabase.co"})
                self.assertNotIsInstance(caught.exception, safety.LocalTestsDisabled)

    def test_hosted_generic_target_cannot_hide_behind_valid_local_settings(self):
        env = synthetic_settings()
        env["SUPABASE_URL"] = "https://example.supabase.co"
        with self.assertRaises(safety.LocalTestConfigurationError):
            safety.local_test_settings(env)

    def test_dedicated_settings_are_required_and_generic_keys_are_not_selected(self):
        env = synthetic_settings()
        env.update(SUPABASE_ANON_KEY="synthetic-generic-anon", SUPABASE_SERVICE_ROLE_KEY="synthetic-generic-service")
        settings = safety.local_test_settings(env)
        self.assertEqual(settings.anon_key, "synthetic-local-anon")
        self.assertEqual(settings.service_role_key, "synthetic-local-service")
        for name in ("LOCAL_SUPABASE_URL", "LOCAL_SUPABASE_ANON_KEY", "LOCAL_SUPABASE_SERVICE_ROLE_KEY"):
            incomplete = dict(env)
            del incomplete[name]
            with self.assertRaises(safety.LocalTestConfigurationError):
                safety.local_test_settings(incomplete)

    def test_settings_constructor_and_errors_do_not_expose_credentials(self):
        settings = safety.local_test_settings(synthetic_settings())
        self.assertNotIn(settings.anon_key, repr(settings))
        self.assertNotIn(settings.service_role_key, repr(settings))
        with self.assertRaises(safety.LocalTestConfigurationError) as caught:
            safety.SupabaseLocalSettings("http://user:synthetic-secret@evil.test:56000", "a", "s")
        self.assertNotIn("synthetic-secret", str(caught.exception))

    def test_rejects_scheme_host_and_port_changes(self):
        for destination in ("https://127.0.0.1:56000", "http://127.0.0.2:56000", "http://127.0.0.1:56001"):
            with self.assertRaises(safety.LocalTestConfigurationError):
                safety.require_local_url(destination, origin=LOCAL)

    def test_urllib_rejects_hosted_url_before_constructing_transport(self):
        with patch.object(safety.request, "build_opener") as build:
            with self.assertRaises(safety.LocalTestConfigurationError):
                safety.open_local_request(Request("https://example.supabase.co/rest/v1/transactions"))
            build.assert_not_called()

    def test_urllib_only_dispatches_to_mock_in_diagnostic_scope(self):
        transport = Mock(return_value=SimpleNamespace(status=200))
        with safety.diagnostic_transport_guard(LOCAL, urllib_transport=transport):
            req = Request(LOCAL + "/auth/v1/keys", headers={"apikey": "synthetic"})
            safety.open_local_request(req, origin=LOCAL)
            transport.assert_called_once_with(req, data=None, timeout=10)

    def test_redirect_handler_never_follows_even_another_local_url(self):
        for url in ("https://example.supabase.co", LOCAL + "/elsewhere"):
            with self.assertRaises(safety.LocalTestConfigurationError):
                safety.NoLocalRedirects().redirect_request(None, None, 307, "redirect", {}, url)

    def test_requests_rejects_hosted_url_before_original_transport(self):
        original = Mock()
        guarded = safety.local_session_request(original, LOCAL)
        with self.assertRaises(safety.LocalTestConfigurationError):
            guarded(SimpleNamespace(trust_env=True), "POST", "https://example.supabase.co/rest/v1/transactions")
        original.assert_not_called()

    def test_requests_disables_environment_proxies_and_redirects(self):
        original = Mock(side_effect=lambda session, *args, **kwargs: SimpleNamespace(
            status_code=307, trust_env_during_call=session.trust_env
        ))
        session = SimpleNamespace(trust_env=True)
        response = safety.local_session_request(original, LOCAL)(
            session, "POST", LOCAL + "/rest/v1/transactions",
            allow_redirects=True, json={"synthetic": True}
        )
        self.assertTrue(session.trust_env)
        self.assertFalse(response.trust_env_during_call)
        self.assertEqual(original.call_args.kwargs["proxies"], {})
        self.assertIs(original.call_args.kwargs["allow_redirects"], False)
        self.assertEqual(response.status_code, 307)
        original.assert_called_once()

    def test_requests_rejects_explicit_proxy_before_original_transport(self):
        original = Mock()
        with self.assertRaises(safety.LocalTestConfigurationError):
            safety.local_session_request(original, LOCAL)(
                SimpleNamespace(trust_env=True), "GET", LOCAL,
                proxies={"http": "http://synthetic.invalid:9"}
            )
        original.assert_not_called()

    def test_guard_is_dependency_of_both_mutating_user_fixtures(self):
        for filename, fixture in (
            ("test_supabase_rls_integration.py", "rls_users"),
            ("test_secure_financial_local_integration.py", "secure_route_users"),
        ):
            tree = ast.parse((ROOT / "backend/tests" / filename).read_text(encoding="utf-8"))
            node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == fixture)
            self.assertIn("local_network_guard", [arg.arg for arg in node.args.args])

    def test_seeded_category_lookup_is_read_only_and_checks_owner(self):
        tree = ast.parse((ROOT / "backend/tests/test_supabase_rls_integration.py").read_text(encoding="utf-8"))
        node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "_seeded_expense_category")
        category = {"id": "synthetic-id", "user_id": "synthetic-user", "type": "expense", "is_default": True}
        transport = Mock(return_value=SimpleNamespace(status=200, body=[category]))
        namespace = {
            "_http_json": transport,
            "_rest_url": lambda settings, table, query: f"{settings.url}/rest/v1/{table}?{query}",
            "_postgrest_headers": lambda settings, user: {"Authorization": "synthetic"},
        }
        exec(compile(ast.Module(body=[node], type_ignores=[]), "<seeded-category-source>", "exec",
                     flags=__future__.annotations.compiler_flag), namespace)
        lookup = namespace["_seeded_expense_category"]
        settings = safety.local_test_settings(synthetic_settings())
        self.assertEqual(lookup(settings, SimpleNamespace(id="synthetic-user")), category)
        self.assertEqual(transport.call_args.args[0], "GET")
        self.assertIn("is_default=eq.true", transport.call_args.args[1])
        with self.assertRaises(AssertionError):
            lookup(settings, SimpleNamespace(id="other-user"))
        transport.return_value = SimpleNamespace(status=200, body=[])
        with self.assertRaises(AssertionError):
            lookup(settings, SimpleNamespace(id="synthetic-user"))

    def test_category_contract_allows_only_own_additions(self):
        tree = ast.parse((ROOT / "backend/tests/test_supabase_rls_integration.py").read_text(encoding="utf-8"))
        node = next(n for n in tree.body if isinstance(n, ast.FunctionDef)
                    and n.name == "test_categories_rls_enforces_cross_user_ownership")
        users = (SimpleNamespace(id="user-a"), SimpleNamespace(id="user-b"))
        categories = ({"id": "cat-a", "user_id": "user-a", "name": "Food"},
                      {"id": "cat-b", "user_id": "user-b", "name": "Food"})
        denied = SimpleNamespace(status=403, body={})
        allowed = SimpleNamespace(status=201, body={})
        own_only = lambda *args, payload, **kwargs: allowed if payload["user_id"] == "user-a" else denied  # noqa: E731
        transport, update, delete = Mock(side_effect=own_only), Mock(return_value=denied), Mock(return_value=denied)

        def select(settings, table, user, row_id):
            return [row for row in categories if row["id"] == row_id and row["user_id"] == user.id]

        namespace = {
            "uuid": uuid, "_http_json": transport, "_patch_by_id": update, "_delete_by_id": delete,
            "_select_by_id": select, "_rest_url": lambda *args: LOCAL + "/rest/v1/categories",
            "_postgrest_headers": lambda *args, **kwargs: {},
        }
        exec(compile(ast.Module(body=[node], type_ignores=[]), "<category-contract-source>", "exec",
                     flags=__future__.annotations.compiler_flag), namespace)
        contract = namespace[node.name]
        contract(None, users, categories)
        self.assertEqual(transport.call_count, 2)
        self.assertEqual(update.call_count, 4)
        self.assertEqual(delete.call_count, 2)
        # Each weakening must be noticed: adding for others, changing owners, deleting.
        for mock, weak in ((transport, allowed), (update, SimpleNamespace(status=200, body=[])),
                           (delete, SimpleNamespace(status=204, body=None))):
            with self.subTest(weak=weak.status), patch.object(mock, "side_effect", lambda *a, _r=weak, **k: _r):
                with self.assertRaises(AssertionError):
                    contract(None, users, categories)

    def test_signup_account_is_registered_before_signin_failure(self):
        tree = ast.parse((ROOT / "backend/tests/test_supabase_rls_integration.py").read_text(encoding="utf-8"))
        node = next(n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == "_create_user")
        transport = Mock(side_effect=[
            SimpleNamespace(status=201, body={"user": {"id": "synthetic-user"}}),
            SimpleNamespace(status=401, body={}),
        ])
        namespace = {
            "uuid": uuid, "_http_json": transport, "SupabaseUser": SimpleNamespace,
            "_auth_url": lambda settings, path: LOCAL + "/auth/v1/" + path,
            "_headers": lambda *args: {},
        }
        exec(compile(ast.Module(body=[node], type_ignores=[]), "<signup-source>", "exec",
                     flags=__future__.annotations.compiler_flag), namespace)
        registry = []
        with self.assertRaises(AssertionError):
            namespace[node.name](SimpleNamespace(anon_key="synthetic"), "synthetic", registry)
        self.assertEqual([user.id for user in registry], ["synthetic-user"])


if __name__ == "__main__":
    unittest.main()
