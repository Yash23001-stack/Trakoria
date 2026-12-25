"""Dependency-free source lint for the repository's unquoted SQL style.

These tests never import the app, read credentials, or execute SQL. They are not
a PostgreSQL parser: runtime policies, inherited ACLs and JWTs need local tests.
"""

from pathlib import Path
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]


def creation_contract_errors(sql, table):
    """Bind grants and final owner clauses to each table and permitted command."""
    sql = " ".join(re.sub(r"--[^\n]*", "", sql).lower().split())
    errors = []
    granted = set()
    for privileges, names in re.findall(
        r"\bgrant ([^;]+?) on (?:table )?([^;]+?) to authenticated;", sql
    ):
        if f"public.{table}" in {name.strip() for name in names.split(",")}:
            # A column list narrows a grant; the command still needs its policy.
            granted.update(op.strip() for op in re.sub(r"\([^)]*\)", "", privileges).split(","))
    if not granted or not granted <= {"select", "insert", "update", "delete"}:
        errors.append("missing or excessive authenticated grants")
    if (f"alter table public.{table} enable row level security;" not in sql
            or f"alter table public.{table} disable row level security;" in sql):
        errors.append("missing RLS enablement")

    policies = {}
    for action, name, target, body in re.findall(
        r"\b(create|alter|drop) policy (\w+) on public\.(\w+)([^;]*);", sql
    ):
        if target != table:
            continue
        if action == "drop":
            policies.pop(name, None)
        elif action == "create":
            command = re.search(r"\bfor (select|insert|update|delete|all)\b", body)
            policies[name] = (command[1] if command else "all", body.strip())
        elif name in policies:
            # 002 restates all role/owner clauses, rather than partially changing
            # them. This deliberately accepts only that reviewed ALTER style.
            policies[name] = (policies[name][0], body.strip())
        else:
            errors.append("ALTER without a matching CREATE policy")

    commands = [command for command, _ in policies.values()]
    if sorted(commands) != sorted(granted):
        errors.append("policies do not match granted commands")
    for command, body in policies.values():
        roles = re.search(r"\bto (.+?)(?= using | with check |$)", body)
        using = re.search(r"\busing (.+?)(?= with check |$)", body)
        check = re.search(r"\bwith check (.+)$", body)
        if not roles or roles[1] != "authenticated":
            errors.append("policy role must be authenticated")
        if command != "insert" and (not using or using[1] != "(user_id = auth.uid())"):
            errors.append("missing exact owner USING")
        if command in {"insert", "update"} and (
            not check or check[1] != "(user_id = auth.uid())"
        ):
            errors.append("missing exact owner WITH CHECK")
    return errors


VALID = """
create table public.example (user_id uuid);
alter table public.example enable row level security;
grant select, update on table public.example to authenticated;
create policy example_select on public.example for select to authenticated
  using (user_id = auth.uid());
create policy example_update on public.example for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
"""


class GrantPolicyContracts(unittest.TestCase):
    def test_each_creation_file_bundles_its_contract(self):
        migrations = ROOT / "supabase/migrations"
        for path in sorted(migrations.glob("*.sql")):
            sql = path.read_text(encoding="utf-8")
            tables = re.findall(r"create table (?:if not exists )?public\.(\w+)\s*\(", sql.lower())
            if path.name == "001_initial_schema.sql":
                sql += "\n" + (migrations / "002_foundation_hardening.sql").read_text(encoding="utf-8")
            for table in tables:
                with self.subTest(file=path.name, table=table):
                    self.assertEqual(creation_contract_errors(sql, table), [])

    def test_complete_migration_chain_per_table(self):
        sql = "\n".join(path.read_text(encoding="utf-8") for path in sorted(
            (ROOT / "supabase/migrations").glob("*.sql")
        ))
        for table in ("categories", "transactions", "budgets"):
            with self.subTest(table=table):
                self.assertEqual(creation_contract_errors(sql, table), [])

    def test_accepts_owner_policies_for_each_granted_command(self):
        self.assertEqual(creation_contract_errors(VALID, "example"), [])

    def test_rejects_owner_check_on_another_table(self):
        sql = VALID.replace("on public.example for", "on public.unrelated for")
        self.assertIn("policies do not match granted commands", creation_contract_errors(sql, "example"))

    def test_rejects_missing_update_with_check(self):
        sql = VALID.replace(" with check (user_id = auth.uid())", "")
        self.assertIn("missing exact owner WITH CHECK", creation_contract_errors(sql, "example"))

    def test_rejects_broadened_owner_expression(self):
        sql = VALID.replace("using (user_id = auth.uid())", "using (user_id = auth.uid() or true)")
        self.assertIn("missing exact owner USING", creation_contract_errors(sql, "example"))

    def test_rejects_public_policy_role(self):
        sql = VALID.replace("for select to authenticated", "for select to public")
        self.assertIn("policy role must be authenticated", creation_contract_errors(sql, "example"))

    def test_rejects_grant_for_another_table(self):
        sql = VALID.replace("on table public.example", "on table public.unrelated")
        self.assertIn("missing or excessive authenticated grants", creation_contract_errors(sql, "example"))

    def test_rejects_wrong_policy_command(self):
        sql = VALID.replace("for update", "for delete")
        self.assertIn("policies do not match granted commands", creation_contract_errors(sql, "example"))

    def test_rejects_disabled_rls(self):
        sql = VALID.replace("enable row level security", "disable row level security")
        self.assertIn("missing RLS enablement", creation_contract_errors(sql, "example"))

    def test_rejects_disabling_rls_after_enablement(self):
        sql = VALID + "alter table public.example disable row level security;"
        self.assertIn("missing RLS enablement", creation_contract_errors(sql, "example"))


if __name__ == "__main__":
    unittest.main()
