"""Static foundation expectations, not SQL execution or effective live ACLs."""

from pathlib import Path
import re
import unittest

from test_grants_policy_contracts import creation_contract_errors


ROOT = Path(__file__).resolve().parents[2]
FUNCTIONS = {
    "set_updated_at()", "ensure_owned_category_matches_transaction()",
    "ensure_owned_category_matches_budget()", "create_default_categories_for_user(uuid)",
    "handle_new_auth_user()",
}
API_ROLES = {"public", "anon", "authenticated", "authenticator", "service_role"}
EXPECTED_GRANTS = {
    "categories": {"select"},
    "transactions": {"select", "insert", "update", "delete"},
    "budgets": {"select", "insert", "update", "delete"},
}


def compact(sql):
    return " ".join(re.sub(r"--[^\n]*", "", sql).lower().split())


def internal_seeder_errors(initial, hardening):
    initial, hardening = compact(initial), compact(hardening)
    errors = []
    definition = re.search(
        r"create or replace function public\.create_default_categories_for_user"
        r"\(target_user_id uuid\)(.*?)\$\$;", hardening
    )
    if not definition or not all(token in definition[1] for token in (
        "security definer set search_path = pg_catalog, pg_temp",
        "insert into public.categories (user_id, name, type, is_default)",
        "on conflict (user_id, type, (lower(name))) do nothing;",
    )):
        errors.append("missing trusted internal seeder definition")
    if not all(token in hardening for token in (
        "current_user <> 'postgres'", "p.proowner = 'postgres'::regrole",
        "c.relowner = 'postgres'::regrole",
    )):
        errors.append("missing trusted owner prerequisites")
    revoke = re.search(r"revoke all privileges on function (.*?) from ([^;]+);", hardening)
    if (not revoke or set(revoke[2].split(", ")) != API_ROLES
            or any(f"public.{signature}" not in revoke[1] for signature in FUNCTIONS)):
        errors.append("missing internal function revocation")
    grants = re.findall(r"grant execute on function (.*?) to ([^;]+);", hardening)
    if (len(grants) != 1 or grants[0][1] != "postgres"
            or any(f"public.{signature}" not in grants[0][0] for signature in FUNCTIONS)):
        errors.append("unexpected direct function execution grant")
    denial = re.search(
        r"if exists \(select 1 from pg_roles r cross join pg_proc p (.*?) then", hardening
    )
    if not denial or not all(token in denial[1] for token in (
        "('anon', 'authenticated', 'authenticator', 'service_role')",
        "has_function_privilege(r.oid, p.oid, 'execute')",
        *(f"to_regprocedure('public.{signature}')" for signature in FUNCTIONS),
    )):
        errors.append("missing effective function execution assertion")
    if not all(token in initial + " " + hardening for token in (
        "perform public.create_default_categories_for_user(new.id);",
        "after insert on auth.users for each row execute function public.handle_new_auth_user();",
        "alter function public.handle_new_auth_user() security definer;",
        "alter function public.handle_new_auth_user() set search_path = pg_catalog, pg_temp;",
        "grant select, insert on table public.categories to postgres;",
    )):
        errors.append("missing trusted signup execution chain")
    return errors


def foundation_table_errors(initial, hardening):
    sql = compact(initial + "\n" + hardening)
    errors = []
    for table, expected in EXPECTED_GRANTS.items():
        operations = set()
        for privileges, names in re.findall(
            r"\bgrant ([^;]+?) on (?:table )?([^;]+?) to authenticated;", sql
        ):
            if f"public.{table}" in {name.strip() for name in names.split(",")}:
                operations.update(op.strip() for op in privileges.split(","))
        if operations != expected:
            errors.append(f"{table}: unexpected authenticated operations")
        errors.extend(f"{table}: {message}" for message in creation_contract_errors(sql, table))
    for statement in re.findall(r"\bgrant [^;]+;", sql):
        if " on all " in statement:
            errors.append("blanket grant requires review")
        if any(f"public.{table}" in statement for table in EXPECTED_GRANTS):
            recipients = statement.rsplit(" to ", 1)[-1].rstrip(";").split(",")
            if {"anon", "public"}.intersection(role.strip() for role in recipients):
                errors.append("anonymous financial grant")
    return errors


class FoundationSecurityContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.initial = (ROOT / "supabase/migrations/001_initial_schema.sql").read_text(encoding="utf-8")
        cls.hardening = (ROOT / "supabase/migrations/002_foundation_hardening.sql").read_text(encoding="utf-8")

    def test_internal_seeder_is_protected_by_acl_and_trusted_owner_source(self):
        self.assertEqual(internal_seeder_errors(self.initial, self.hardening), [])

    def test_seeder_has_no_inline_caller_uid_check_in_either_migration(self):
        # Correct the historical premise: this is an internal function, not an
        # authenticated RPC that compares its target parameter to auth.uid().
        for sql in (self.initial, self.hardening):
            definition = re.search(
                r"create or replace function public\.create_default_categories_for_user"
                r"\(target_user_id uuid\)(.*?)\$\$;", compact(sql)
            )[1]
            self.assertNotIn("auth.uid()", definition)
            self.assertEqual(definition.count("(target_user_id,"), 13 if sql == self.initial else 14)

    def test_exact_final_table_and_policy_source_contract(self):
        self.assertEqual(foundation_table_errors(self.initial, self.hardening), [])

    def test_rejects_removed_seeder_revocation(self):
        sql = self.hardening.replace("  public.create_default_categories_for_user(uuid),", "", 2)
        self.assertIn("missing internal function revocation", internal_seeder_errors(self.initial, sql))

    def test_rejects_removed_owner_precondition(self):
        sql = self.hardening.replace("p.proowner = 'postgres'::regrole", "true")
        self.assertIn("missing trusted owner prerequisites", internal_seeder_errors(self.initial, sql))

    def test_rejects_untrusted_seeder_search_path(self):
        sql = self.hardening.replace("set search_path = pg_catalog, pg_temp", "set search_path = public", 1)
        self.assertIn("missing trusted internal seeder definition", internal_seeder_errors(self.initial, sql))

    def test_rejects_api_execute_regrant(self):
        sql = self.hardening + "\ngrant execute on function public.create_default_categories_for_user(uuid) to authenticated;"
        self.assertIn("unexpected direct function execution grant", internal_seeder_errors(self.initial, sql))

    def test_rejects_missing_effective_execute_assertion(self):
        sql = self.hardening.replace("has_function_privilege(r.oid, p.oid, 'EXECUTE')", "false")
        self.assertIn("missing effective function execution assertion", internal_seeder_errors(self.initial, sql))

    def test_rejects_narrowing_grants_even_if_matching_policy_is_removed(self):
        sql = self.hardening.replace("grant select, insert, update, delete", "grant select, insert, delete")
        for table in ("transactions", "budgets"):
            sql += f"\ndrop policy {table}_update_own on public.{table};"
        self.assertIn("transactions: unexpected authenticated operations", foundation_table_errors(self.initial, sql))

    def test_rejects_category_write_grants_and_anonymous_grants(self):
        for addition in (
            "grant insert on table public.categories to authenticated;",
            "grant select on table public.transactions to anon;",
            "grant select on table public.budgets to public;",
        ):
            with self.subTest(addition=addition):
                self.assertTrue(foundation_table_errors(self.initial, self.hardening + addition))

    def test_three_guards_remain_invokers_with_trusted_paths(self):
        sql = compact(self.hardening)
        for signature in FUNCTIONS - {"create_default_categories_for_user(uuid)", "handle_new_auth_user()"}:
            self.assertIn(f"alter function public.{signature} security invoker;", sql)
            self.assertIn(f"alter function public.{signature} set search_path = pg_catalog, pg_temp;", sql)

    def test_effective_table_column_and_service_baseline_assertions_remain(self):
        sql = compact(self.hardening)
        for token in (
            "has_table_privilege(r.oid, s.object_oid, s.privilege)",
            "has_column_privilege(r.oid, s.object_oid, s.column_number, s.privilege)",
            "s.allowed is distinct from case s.object_kind",
            "rolname = 'service_role' and rolbypassrls",
        ):
            self.assertIn(token, sql)


if __name__ == "__main__":
    unittest.main()
