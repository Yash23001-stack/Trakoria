"""T-013 Phase 1: saving again after an unclear result must not create a second record.

FakeStore stands in for PostgREST: it enforces the transactions primary key and
shows each user only their own rows, as the real constraint and RLS do. The real
database behaviour itself is not exercised here.
"""
import threading
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urlsplit

import pytest
import requests

from backend.api import app
from backend.auth import AuthenticatedUser, get_current_user

ID = "3f2b8c1e-5d4a-4f6b-9c7d-1a2b3c4d5e6f"
OTHER_ID = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d"
ENTRY = {"id": ID, "type": "expense", "category": "food", "amount": "120.50", "date": "2026-12-24", "note": "Lunch"}
CATEGORIES = [{"id": "cat-food", "name": "Food", "type": "expense"}, {"id": "cat-rent", "name": "Rent", "type": "expense"}]


class Reply:
    def __init__(self, status_code, data):
        self.status_code, self._data, self.text = status_code, data, ""
        self.headers = {"Content-Range": f"*/{len(data)}" if isinstance(data, list) else "*/0"}

    def json(self):
        return self._data


class FakeStore:
    def __init__(self):
        self.rows, self.lose_next_reply, self.lock = [], None, threading.Lock()

    def send(self, method, url, headers=None, json=None, **_):
        parts = urlsplit(url)
        table, user = parts.path.rsplit("/", 1)[-1], headers["Authorization"].removeprefix("Bearer token-")
        if table == "categories":
            return Reply(200, CATEGORIES)
        if method == "GET":
            wanted = parse_qs(parts.query)["id"][0].removeprefix("eq.")
            return Reply(200, [row for row in self.rows if row["id"] == wanted and row["user_id"] == user])
        assert (method, table) == ("POST", "transactions")
        with self.lock:
            row = {**json, "id": json.get("id") or f"generated-{len(self.rows)}"}
            if any(existing["id"] == row["id"] for existing in self.rows):
                return Reply(409, {"code": "23505", "message": "duplicate key value"})
            self.rows.append(row)
            lost, self.lose_next_reply = self.lose_next_reply, None
        if lost:
            raise lost
        return Reply(201, [])


@pytest.fixture
def store(monkeypatch):
    fake = FakeStore()
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:56000")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "synthetic-anon-key")
    monkeypatch.setattr("backend.postgres.financial._send", fake.send)
    sign_in("a")
    yield fake
    app.dependency_overrides.clear()


def sign_in(user):
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user, None, {"sub": user}, f"token-{user}")


def save(client, **changes):
    return client.post("/api/secure/transactions", json={**ENTRY, **changes})


@pytest.mark.parametrize("failure", [requests.Timeout("synthetic"), requests.ConnectionError("synthetic")])
def test_saving_again_after_a_lost_reply_creates_one_record(client, store, failure):
    store.lose_next_reply = failure
    assert save(client).status_code == 502  # stored, but the caller cannot know
    assert save(client).json() == {"status": "success", "created": False}
    assert save(client).json() == {"status": "success", "created": False}
    assert [row["id"] for row in store.rows] == [ID]


def test_equal_amount_text_and_empty_note_count_as_the_same_entry(client, store):
    assert save(client, amount="120.50", note="").status_code == 200
    store.rows[0]["amount"] = 120.5  # PostgREST returns numeric as a JSON number
    assert save(client, amount="120.5", note="").status_code == 200
    assert len(store.rows) == 1


def test_simultaneous_identical_saves_create_one_record(client, store):
    with ThreadPoolExecutor(max_workers=8) as pool:
        replies = list(pool.map(lambda _: save(client), range(8)))
    assert [reply.status_code for reply in replies] == [200] * 8
    assert [reply.json()["created"] for reply in replies].count(True) == 1
    assert len(store.rows) == 1


@pytest.mark.parametrize("change", [
    {"amount": "120.51"}, {"category": "rent"}, {"date": "2026-12-23"}, {"note": "Dinner"},
])
def test_same_id_with_different_details_is_refused_and_changes_nothing(client, store, change):
    assert save(client).status_code == 200
    before = [dict(row) for row in store.rows]
    response = save(client, **change)
    assert response.status_code == 409
    assert response.json()["detail"] == "This entry was already saved with different details."
    assert store.rows == before


def test_another_users_id_is_refused_without_revealing_or_changing_it(client, store):
    assert save(client).status_code == 200
    sign_in("b")
    response = save(client)
    assert response.status_code == 409
    assert "user" not in response.text and "a" != response.json().get("user_id")
    assert [(row["id"], row["user_id"]) for row in store.rows] == [(ID, "a")]


def test_two_deliberate_identical_purchases_are_both_kept(client, store):
    assert save(client).json() == {"status": "success", "created": True}
    assert save(client, id=OTHER_ID).json() == {"status": "success", "created": True}
    assert len(store.rows) == 2


def test_older_clients_without_an_id_still_work(client, store):
    entry = {key: value for key, value in ENTRY.items() if key != "id"}
    assert client.post("/api/secure/transactions", json=entry).status_code == 200
    assert store.rows[0]["user_id"] == "a"
    assert store.rows[0]["id"] == "generated-0"  # the database chose it


@pytest.mark.parametrize("bad", ["", "1", "not-a-uuid", "3f2b8c1e-5d4a-1f6b-9c7d-1a2b3c4d5e6f", 7])
def test_invalid_ids_are_rejected_before_storage(client, store, bad):
    assert save(client, id=bad).status_code == 422
    assert store.rows == []


def test_duplicate_budget_is_a_conflict_not_an_outage(client, store, monkeypatch):
    def send(method, url, **_):
        if "categories" in urlsplit(url).path:
            return Reply(200, CATEGORIES)
        return Reply(409, {"code": "23505", "message": "synthetic private detail"})

    monkeypatch.setattr("backend.postgres.financial._send", send)
    response = client.post("/api/secure/budgets", json={
        "category": "food", "amount": "10", "period": "monthly", "start_date": "2026-12-01"})
    assert response.status_code == 409
    assert "private" not in response.text


def test_other_storage_conflicts_stay_storage_failures(client, store, monkeypatch):
    def send(method, url, **_):
        if "categories" in urlsplit(url).path:
            return Reply(200, CATEGORIES)
        return Reply(409, {"code": "23503", "message": "foreign key"})

    monkeypatch.setattr("backend.postgres.financial._send", send)
    assert save(client).status_code == 502
