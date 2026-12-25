"""Category routes against scripted storage answers. The real rules are tested in
test_user_categories_postgres.py."""
import uuid
from types import SimpleNamespace

import pytest

from backend.api import app
from backend.auth import AuthenticatedUser, get_current_user

ID, OTHER = str(uuid.uuid4()), str(uuid.uuid4())
URL = "/api/secure/categories"


class Reply:
    def __init__(self, status_code, data):
        self.status_code, self._data, self.text, self.headers = status_code, data, "", {}

    def json(self):
        return self._data


def row(name="Pet Care", kind="expense", hidden=False, default=False, category_id=ID):
    return {"id": category_id, "name": name, "type": kind, "is_default": default, "hidden": hidden}


def error(code, status=400):
    return Reply(status, {"code": code, "message": "private upstream detail"})


@pytest.fixture
def storage(monkeypatch):
    calls, replies = [], []

    def send(method, url, **kwargs):
        calls.append(SimpleNamespace(method=method, path=url.split("/rest/v1/")[1], json=kwargs.get("json"), headers=kwargs["headers"]))
        return replies.pop(0)

    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:56000")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "synthetic-anon-key")
    monkeypatch.setattr("backend.postgres.financial._send", send)
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser("user-a", None, {"sub": "user-a"}, "token-a")
    yield SimpleNamespace(calls=calls, replies=replies)
    app.dependency_overrides.clear()


def shown(**changes):
    return {"id": ID, "name": "pet care", "type": "expense", "is_default": False, "hidden": False, **changes}


def test_list(client, storage):
    storage.replies.append(Reply(200, [row(), row("Food", default=True, hidden=True, category_id=OTHER)]))
    assert client.get(URL).json() == {"editable": True, "categories": [
        shown(), shown(id=OTHER, name="food", is_default=True, hidden=True)]}
    assert storage.calls[0].headers["Authorization"] == "Bearer token-a"


def test_list_is_read_only_until_the_migration_is_applied(client, storage):
    old = {key: value for key, value in row().items() if key != "hidden"}
    storage.replies += [error("42703"), Reply(200, [old])]
    assert client.get(URL).json() == {"editable": False, "categories": [shown()]}


def test_a_storage_outage_is_not_mistaken_for_a_missing_migration(client, storage):
    storage.replies.append(error("XX000", 500))
    assert client.get(URL).status_code == 502
    assert len(storage.calls) == 1


def test_create_takes_the_owner_from_the_token_and_tidies_the_name(client, storage):
    storage.replies.append(Reply(201, [row()]))
    response = client.post(URL, json={"name": "  Pet   Care ", "type": "expense", "user_id": "user-b", "is_default": True})
    assert response.json() == {"category": shown(), "created": True}
    assert storage.calls[0].json == {"user_id": "user-a", "name": "Pet Care", "type": "expense"}


@pytest.mark.parametrize("hidden", [False, True])
def test_creating_an_existing_name_returns_it_and_shows_it_again(client, storage, hidden):
    storage.replies += [error("23505", 409), Reply(200, [row(kind="income", category_id=OTHER), row(hidden=hidden)])]
    if hidden:
        storage.replies.append(Reply(200, [row()]))
    assert client.post(URL, json={"name": "PET CARE", "type": "expense"}).json() == {"category": shown(), "created": False}
    assert [call.method for call in storage.calls] == ["POST", "GET"] + (["PATCH"] if hidden else [])
    if hidden:
        assert storage.calls[2].json == {"hidden": False} and f"id=eq.{ID}" in storage.calls[2].path


@pytest.mark.parametrize("code, status", [("TK001", 409), ("TK002", 422), ("42501", 501), ("42703", 501), ("XX000", 502)])
def test_storage_rules_become_clear_answers_without_upstream_detail(client, storage, code, status):
    for call in (lambda: client.post(URL, json={"name": "Gym", "type": "expense"}), lambda: client.patch(f"{URL}/{ID}", json={"name": "Gym"})):
        storage.replies.append(error(code))
        response = call()
        assert response.status_code == status
        assert "private" not in response.text


def test_rename_and_hide(client, storage):
    storage.replies += [Reply(200, [row("Pets")]), Reply(200, [row("Pets", hidden=True)])]
    assert client.patch(f"{URL}/{ID}", json={"name": "Pets"}).json() == {"category": shown(name="pets")}
    assert client.patch(f"{URL}/{ID}", json={"hidden": True}).json() == {"category": shown(name="pets", hidden=True)}
    assert [call.json for call in storage.calls] == [{"name": "Pets"}, {"hidden": True}]


def test_rename_to_a_name_in_use_and_to_a_missing_row(client, storage):
    storage.replies += [error("23505", 409), Reply(200, [])]
    assert client.patch(f"{URL}/{ID}", json={"name": "Food"}).status_code == 409
    assert client.patch(f"{URL}/{OTHER}", json={"name": "Food"}).status_code == 404


@pytest.mark.parametrize("name", ["", "   ", "x" * 31, "a\u0000b", "\u200b\u200d", 7, None, "x" * 5000])
def test_unusable_names_never_reach_storage(client, storage, name):
    assert client.post(URL, json={"name": name, "type": "expense"}).status_code == 422
    assert storage.calls == []


@pytest.mark.parametrize("name", ["किराणा", "क्‍ष", "Café", "x" * 30, "Kids' school", "🐶"])
def test_real_names_are_accepted(client, storage, name):
    storage.replies.append(Reply(201, [row(name)]))
    assert client.post(URL, json={"name": name, "type": "expense"}).status_code == 200


def test_updates_need_a_change_and_a_valid_id(client, storage):
    assert client.patch(f"{URL}/{ID}", json={}).status_code == 422
    assert client.patch(f"{URL}/not-an-id", json={"hidden": True}).status_code == 422
    assert client.delete(f"{URL}/{ID}").status_code == 405
    assert storage.calls == []


def test_sign_in_is_required(client):
    for call in (client.get(URL), client.post(URL, json={"name": "Gym", "type": "expense"}), client.patch(f"{URL}/{ID}", json={"hidden": True})):
        assert call.status_code == 401
