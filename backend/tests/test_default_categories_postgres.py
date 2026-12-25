"""BUG-031 on a real, throwaway PostgreSQL server: who has default categories.

Same opt-in and isolation as test_transaction_idempotency_postgres.py, whose server
fixture it reuses. The backfill below is the reviewed draft, run only on that server.
"""
import re
import uuid

from .test_transaction_idempotency_postgres import (  # noqa: F401  (fixtures)
    ROOT, entry, load_json, pytestmark, rows, save, server, sign_in, store,
)

DRAFT = ROOT / "supabase/review/003_backfill_default_categories.sql.draft"
PREVIEW = ROOT / "supabase/review/preview_default_categories.sql"
EXPECTED = {
    ("income", name) for name in ("Salary", "Bonus", "Extra Income", "Other")
} | {
    ("expense", name) for name in (
        "Food", "Drink", "Petrol", "Travel", "Shopping", "Bills", "Rent", "Entertainment", "Health", "Other")
}


def categories(database, user):
    listed = load_json(database.must(
        "select coalesce(json_agg(json_build_array(type, name)), '[]') from public.categories where user_id = :'u';", u=user))
    assert len(listed) == len({tuple(item) for item in listed})
    return {tuple(item) for item in listed}


def account_from_before_the_trigger(database):
    user = str(uuid.uuid4())
    database.must("alter table auth.users disable trigger user; insert into auth.users values (:'u'); "
                  "alter table auth.users enable trigger user;", u=user)
    return user


def missing_rows(database):
    total = next(line for line in database.must(PREVIEW.read_text(encoding="utf-8")).splitlines() if line.startswith("total|"))
    return int(total.rsplit("|", 1)[1])


def test_a_new_signup_gets_exactly_the_fourteen_defaults(server):  # noqa: F811
    user = str(uuid.uuid4())
    server.must("insert into auth.users values (:'u');", u=user)
    assert categories(server, user) == EXPECTED


def test_an_older_account_cannot_save_until_the_draft_backfill_and_it_is_repeatable(client, store):  # noqa: F811
    old, partial = account_from_before_the_trigger(store), account_from_before_the_trigger(store)
    # Matching ignores case, and a user's own category is kept as it is.
    store.must("insert into public.categories (user_id, name, type) values (:'u', 'food', 'expense');", u=partial)
    assert categories(store, old) == set()
    assert missing_rows(store) == 14 + 13

    sign_in(old)
    refused = save(client, entry())
    assert (refused.status_code, refused.json()["detail"]) == (422, "Invalid transaction category")
    assert rows(store) == []

    draft = DRAFT.read_text(encoding="utf-8")
    store.must(draft)
    first = store.must("select count(*) from public.categories;")
    store.must(draft)
    assert store.must("select count(*) from public.categories;") == first
    assert missing_rows(store) == 0
    assert categories(store, old) == EXPECTED
    assert categories(store, partial) == (EXPECTED - {("expense", "Food")}) | {("expense", "food")}
    assert save(client, entry()).json() == {"status": "success", "created": True}


def test_every_category_the_forms_offer_can_be_saved(client, store):  # noqa: F811
    source = (ROOT / "frontend/src/utils/categories.ts").read_text(encoding="utf-8")
    offered = {
        (kind, name) for kind in ("expense", "income")
        for name in re.findall(r"'([^']+)'", re.search(rf"{kind}: \[(.*?)\]", source).group(1))
    }
    assert offered == {(kind, name.lower()) for kind, name in EXPECTED}
    for kind, name in sorted(offered):
        assert save(client, entry(type=kind, category=name)).json() == {"status": "success", "created": True}, (kind, name)
