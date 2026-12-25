"""One user can never reach another's records, on a real, throwaway PostgreSQL server (opt-in).

Statements run as the `authenticated` role with a user claim, as PostgREST runs them.
"""
import uuid

import pytest

from .test_transaction_idempotency_postgres import pytestmark, server  # noqa: F401

NEW_ROW = {
    "transactions": "insert into public.transactions (user_id, category_id, amount, type, transaction_date, note) values (:'owner', :'category', 10, 'expense', '2026-12-25', 'x');",
    "budgets": "insert into public.budgets (user_id, category_id, amount, period, start_date) values (:'owner', :'category', 10, 'monthly', '2026-12-01');",
}
CHANGE = {"transactions": "note = 'taken'", "budgets": "amount = 1"}


@pytest.fixture
def people(server):  # noqa: F811
    """Two users, each with one own transaction and budget."""
    result = []
    for _ in range(2):
        user = str(uuid.uuid4())
        server.must("insert into auth.users values (:'u');", u=user)
        food = server.must("select id from public.categories where user_id = :'u' and name = 'Food';", u=user)
        for statement in NEW_ROW.values():
            assert server.as_user(user, statement, owner=user, category=food)[1] is None
        result.append((user, food))
    return result


def rows(database, table, user):
    return database.must(f"select row_to_json(t) from public.{table} t where user_id = :'u' order by id;", u=user)


@pytest.mark.parametrize("table", ["transactions", "budgets"])
def test_reading_changing_and_deleting(server, people, table):  # noqa: F811
    (owner, _), (other, _) = people
    before = rows(server, table, owner)
    assert before
    assert server.as_user(other, f"select count(*) from public.{table} where user_id <> :'other';", other=other) == ("0", None)
    assert server.as_user(owner, f"select count(*) from public.{table};") == ("1", None)
    for change in (f"update public.{table} set {CHANGE[table]} where user_id = :'owner' returning 1", f"delete from public.{table} where user_id = :'owner' returning 1"):
        assert server.as_user(other, f"with changed as ({change}) select count(*) from changed;", owner=owner) == ("0", None)
    assert rows(server, table, owner) == before


@pytest.mark.parametrize("table", ["transactions", "budgets"])
def test_planting_or_moving_records(server, people, table):  # noqa: F811
    (owner, owner_food), (other, _) = people
    before = rows(server, table, owner)
    assert server.as_user(other, NEW_ROW[table], owner=owner, category=owner_food)[1] is not None  # as the other user
    assert server.as_user(other, NEW_ROW[table], owner=other, category=owner_food)[1] is not None  # with the other's category
    assert server.as_user(other, f"update public.{table} set user_id = :'owner';", owner=owner)[1] is not None
    assert server.as_user(other, f"update public.{table} set category_id = :'food';", food=owner_food)[1] is not None
    assert rows(server, table, owner) == before


@pytest.mark.parametrize("table", ["transactions", "budgets", "categories"])
def test_without_a_sign_in(server, table):  # noqa: F811
    assert server.sql(f"begin; set local role anon; select 1 from public.{table}; commit;")[1] == "42501"
    # Signed in without a user claim: no rows.
    assert server.sql(f"begin; set local role authenticated; select count(*) from public.{table}; commit;") == ("0", None)
