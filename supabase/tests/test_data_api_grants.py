"""Offline migration contracts; no dotenv, app imports, or database connections."""

from pathlib import Path
import re
import tomllib

import pytest

from test_migration_package import compact, deny_network  # noqa: F401
from test_grants_policy_contracts import creation_contract_errors


ROOT = Path(__file__).resolve().parents[2]
MIGRATIONS = ROOT / "supabase/migrations"
TABLES = {"categories", "transactions", "budgets"}


def created_tables(sql):
    return re.findall(r"create table (?:if not exists )?public\.(\w+)\s*\(", sql)


def test_reset_opts_out_of_automatic_data_api_grants():
    config = tomllib.loads((ROOT / "supabase/config.toml").read_text(encoding="utf-8"))
    assert config["api"]["auto_expose_new_tables"] is False
    assert "public" in config["api"]["schemas"]


def test_complete_financial_table_inventory_and_no_sequence_dependencies():
    sql = " ".join(compact(path) for path in sorted(MIGRATIONS.glob("*.sql")))
    assert set(created_tables(sql)) == TABLES  # Update the audit when adding a table.
    assert sql.count("id uuid primary key default gen_random_uuid()") == 3
    assert not re.search(r"\b(serial|bigserial|smallserial|nextval|sequence|identity)\b", sql)
    assert not re.search(r"create (?:materialized )?view\b", sql)


@pytest.mark.parametrize("path", sorted(MIGRATIONS.glob("*.sql")), ids=lambda p: p.name)
def test_future_table_creation_bundles_grants_rls_and_policies(path):
    sql = compact(path)
    if path.name == "001_initial_schema.sql":
        # Immutable, previously applied baseline: 002 supplies its explicit ACLs.
        sql += " " + compact(MIGRATIONS / "002_foundation_hardening.sql")
    for table in created_tables(compact(path)):
        assert not (errors := creation_contract_errors(sql, table)), (table, errors)


def test_migrations_do_not_restore_blanket_or_anonymous_financial_access():
    for path in MIGRATIONS.glob("*.sql"):
        sql = compact(path)
        assert "alter default privileges" not in sql
        for statement in re.findall(r"\bgrant\s+[^;]+;", sql):
            assert " on all " not in statement
            if any(f"public.{table}" in statement for table in TABLES):
                targets = statement.rsplit(" to ", 1)[-1].rstrip(";").split(",")
                assert not {"anon", "public"}.intersection(t.strip() for t in targets)


def test_hosted_audit_is_catalog_only_and_not_a_migration():
    path = ROOT / "supabase/review/data_api_grants_audit.sql"
    sql = compact(path)
    assert not re.search(r"\b(insert|update|delete|alter|create|drop|grant|revoke)\b", re.sub(r"'[^']*'", "", sql))
    assert not re.search(r"\bfrom (public\.|auth\.)", sql)
    for check in ("has_table_privilege", "has_column_privilege", "has_schema_privilege", "has_function_privilege", "pg_policies"):
        assert check in sql
    assert path.parent != MIGRATIONS
