"""Migration 004 on a real, throwaway PostgreSQL server: users' own categories.

Same opt-in and isolation as test_transaction_idempotency_postgres.py. Statements run
as the `authenticated` role with a user claim, as PostgREST runs them.
"""
import uuid
from concurrent.futures import ThreadPoolExecutor

import pytest

from .test_transaction_idempotency_postgres import ROOT, load_json, pytestmark, server  # noqa: F401

ADD = "insert into public.categories (user_id, name, type) values (:'owner', :'name', :'type');"


@pytest.fixture
def users(server):  # noqa: F811
    pair = str(uuid.uuid4()), str(uuid.uuid4())
    server.must("insert into auth.users values (:'a'), (:'b');", a=pair[0], b=pair[1])
    return pair


def add(database, user, name, owner=None, kind="expense"):
    return database.as_user(user, ADD, owner=owner or user, name=name, type=kind)[1]


def own(database, user):
    return load_json(database.must(
        "select coalesce(json_agg(name order by name), '[]') from public.categories "
        "where user_id = :'u' and not is_default;", u=user))


def test_add_rename_hide_and_no_delete(server, users):  # noqa: F811
    user, _ = users
    assert add(server, user, "Pet care") is None
    assert server.as_user(user, "update public.categories set name = 'Pets', hidden = true where name = 'Pet care';")[1] is None
    assert own(server, user) == ["Pets"]
    assert server.as_user(user, "delete from public.categories where name = 'Pets';")[1] == "42501"


def test_defaults_can_be_hidden_but_not_renamed(server, users):  # noqa: F811
    user, _ = users
    assert server.as_user(user, "update public.categories set hidden = true where name = 'Food';")[1] is None
    assert server.as_user(user, "update public.categories set name = 'Meals' where name = 'Food';")[1] == "TK002"


@pytest.mark.parametrize("column, value", [
    ("is_default", "true"), ("type", "'income'"), ("user_id", "auth.uid()"), ("id", "gen_random_uuid()"), ("icon", "'x'"),
])
def test_other_columns_cannot_be_changed(server, users, column, value):  # noqa: F811
    assert server.as_user(users[0], f"update public.categories set {column} = {value};")[1] == "42501"


def test_a_user_cannot_claim_a_default_or_an_id(server, users):  # noqa: F811
    for extra, value in (("is_default", "true"), ("id", "gen_random_uuid()"), ("hidden", "true")):
        statement = f"insert into public.categories (user_id, name, type, {extra}) values (auth.uid(), 'X', 'expense', {value});"
        assert server.as_user(users[0], statement)[1] == "42501"


def test_users_cannot_touch_each_other(server, users):  # noqa: F811
    a, b = users
    assert add(server, a, "Private") is None
    assert add(server, b, "Planted", owner=a) == "42501"
    seen = server.as_user(
        b, "with changed as (update public.categories set hidden = true where user_id = :'a' returning 1) "
           "select count(*) from changed;", a=a)
    assert seen == ("0", None)
    assert server.as_user(b, "select count(*) from public.categories where user_id = :'a';", a=a) == ("0", None)
    assert server.must("select count(*) from public.categories where user_id = :'a' and hidden;", a=a) == "0"
    # The same name in two accounts is fine.
    assert add(server, b, "Private") is None


def test_anonymous_has_no_access(server):  # noqa: F811
    for statement in ("select 1 from public.categories;", "update public.categories set hidden = true;"):
        assert server.sql(f"begin; set local role anon; {statement} commit;")[1] == "42501"


@pytest.mark.parametrize("name, error", [
    ("", "23514"), (" Gym", "23514"), ("Gym ", "23514"), ("x" * 31, "23514"), ("a\tb", "23514"),
    ("x" * 30, None), ("किराणा", None), ("FOOD", "23505"),
])
def test_names(server, users, name, error):  # noqa: F811
    assert add(server, users[0], name) == error


def test_a_name_is_unique_per_type_ignoring_case(server, users):  # noqa: F811
    assert add(server, users[0], "Gifts") is None
    assert add(server, users[0], "gifts") == "23505"
    assert add(server, users[0], "Gifts", kind="income") is None


def test_the_limit_holds_under_simultaneous_requests_and_per_user(server, users):  # noqa: F811
    a, b = users
    server.must("insert into public.categories (user_id, name, type) "
                "select :'a', 'Own ' || n, 'expense' from generate_series(1, 47) n;", a=a)
    with ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda n: add(server, a, f"Rush {n}"), range(8)))
    assert sorted(map(str, results)) == ["None"] * 3 + ["TK001"] * 5
    assert len(own(server, a)) == 50
    assert add(server, b, "Still fine") is None


def test_a_new_signup_still_gets_its_defaults(server, users):  # noqa: F811
    assert server.must("select count(*) from public.categories where user_id = :'u' and is_default and not hidden;", u=users[0]) == "14"


def test_applying_it_twice_fails_and_changes_nothing(server):  # noqa: F811
    text = (ROOT / "supabase/migrations/004_user_categories.sql").read_text(encoding="utf-8")
    before = server.must("select count(*) from pg_policies;")
    assert server.sql(f"begin;\n{text}\ncommit;")[1] == "P0001"
    assert server.must("select count(*) from pg_policies;") == before


def test_the_hosted_audit_passes_and_rollback_returns_to_read_only(server, users):  # noqa: F811
    audit = (ROOT / "supabase/review/hosted_security_audit.sql").read_text(encoding="utf-8")
    # C15 lists pgcrypto here: this server keeps extensions in public, Supabase does not.
    failures = [line for line in server.must(audit).splitlines() if line.endswith("|FAIL") and not line.startswith("C15|")]
    assert failures == []
    user, _ = users
    assert add(server, user, "Keep me") is None
    server.must((ROOT / "supabase/review/004_user_categories_rollback.sql").read_text(encoding="utf-8"))
    try:
        assert add(server, user, "No more") == "42501"
        assert own(server, user) == ["Keep me"]
        assert server.must("select count(*) from pg_policies where tablename = 'categories';") == "1"
    finally:
        # Later tests in this module share the server: put the migration back.
        text = (ROOT / "supabase/migrations/004_user_categories.sql").read_text(encoding="utf-8")
        server.must("alter table public.categories drop column hidden;")
        server.must(f"begin;\n{text}\ncommit;")
