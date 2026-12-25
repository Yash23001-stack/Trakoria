"""The backup tool on a real, throwaway PostgreSQL server (opt-in, synthetic data)."""
import importlib.util
import uuid

import pytest

from .test_transaction_idempotency_postgres import ROOT, pytestmark, server  # noqa: F401

spec = importlib.util.spec_from_file_location("backup_database", ROOT / "scripts" / "backup_database.py")
tool = importlib.util.module_from_spec(spec)
spec.loader.exec_module(tool)


@pytest.fixture
def source(server):  # noqa: F811
    server.must("create table if not exists auth.identities (id uuid primary key, user_id uuid, provider text);")
    for note in ("Dinner", 'Quote " \\ tab\t and ₹', "Two\nlines", "\\."):
        user = str(uuid.uuid4())
        server.must(
            "insert into auth.users values (:'u'); insert into auth.identities values (gen_random_uuid(), :'u', 'google');"
            "insert into public.transactions (user_id, category_id, amount, type, transaction_date, note)"
            " select :'u', id, 1300.50, 'expense', '2026-12-25', :'note' from public.categories where user_id = :'u' and name = 'Food';"
            "insert into public.budgets (user_id, category_id, amount, period, start_date)"
            " select :'u', id, 5000, 'monthly', '2026-12-01' from public.categories where user_id = :'u' and name = 'Food';",
            u=user, note=note)
    return {"PGHOST": "127.0.0.1", "PGPORT": str(server.port), "PGUSER": "postgres", "PGDATABASE": "postgres"}


def test_a_backup_is_complete_and_restores(server, source, tmp_path):  # noqa: F811
    live = {table: int(server.must(f"select count(*) from {table};")) for table in tool.TABLES}
    file, counts = tool.backup(source, tmp_path / "private")
    assert counts == live
    assert counts["public.transactions"] >= 4
    assert [path.name for path in (tmp_path / "private").iterdir()] == [file.name]


def test_a_damaged_or_incomplete_backup_is_refused(source, tmp_path, monkeypatch):
    whole = tmp_path / "whole.dump"
    tool.dump(source, whole)
    cut = tmp_path / "cut.dump"
    cut.write_bytes(whole.read_bytes()[:-400])
    with pytest.raises(tool.BackupError, match="pg_restore failed"):
        tool.verify(cut)
    partial = tmp_path / "partial.dump"
    with monkeypatch.context() as only:
        only.setattr(tool, "TABLES", tool.TABLES[:-1])
        tool.dump(source, partial)
    with pytest.raises(tool.BackupError, match="public.budgets"):
        tool.verify(partial)


def test_a_failed_dump_leaves_no_file_that_looks_finished(source, tmp_path):
    with pytest.raises(tool.BackupError, match="pg_dump failed"):
        tool.backup({**source, "PGPORT": "1"}, tmp_path / "private")
    assert list((tmp_path / "private").glob("*.dump")) == []


def test_a_folder_inside_a_repository_is_refused(source):
    with pytest.raises(tool.BackupError, match="outside every Git repository"):
        tool.backup(source, ROOT / "backups")
    assert not (ROOT / "backups").exists()
