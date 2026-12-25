"""Duplicate protection on a real, throwaway PostgreSQL server (T-013 Phase 1.1).

Opt-in: TRAKORIA_RUN_LOCAL_POSTGRES_TESTS=1, with PostgreSQL 17+ programs on PATH or
in TRAKORIA_PG_BIN. The test creates its own server in a temporary folder on a random
loopback port, applies the repository's migrations unchanged, uses synthetic data only
and removes everything afterwards. It reads no .env file or credentials and never
connects to an existing server.

Real here: the primary key, triggers, grants, RLS, transactions and locking.
Stand-ins: the small auth schema and roles that Supabase provides, and PostgREST, whose
requests run as SQL under the same role and claims. Its status mapping is reproduced.
"""
import json
import os
import shutil
import socket
import subprocess
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

import pytest
import requests

from backend.api import app
from backend.auth import AuthenticatedUser, get_current_user

pytestmark = pytest.mark.skipif(
    os.environ.get("TRAKORIA_RUN_LOCAL_POSTGRES_TESTS") != "1", reason="throwaway PostgreSQL test is opt-in",
)

ROOT = Path(__file__).resolve().parents[2]
USER_A, USER_B = str(uuid.uuid4()), str(uuid.uuid4())
STATUS_FOR = {"23505": 409, "23503": 409, "42501": 403}  # as documented by PostgREST
COLUMNS = "id, user_id, category_id, amount, type, transaction_date, note"
SUPABASE_STAND_INS = """
create role anon nologin; create role authenticated nologin;
create role service_role nologin bypassrls; create role authenticator nologin noinherit;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated;
"""


class Reply:
    def __init__(self, status_code, data):
        self.status_code, self._data, self.text, self.headers = status_code, data, "", {}

    def json(self):
        return self._data


class ThrowawayServer:
    def __init__(self, folder: Path):
        self.data, self.log = folder / "data", folder / "server.log"
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            self.port = probe.getsockname()[1]
        # No inherited PG* setting may redirect a command to another server.
        self.env = {key: value for key, value in os.environ.items() if not key.upper().startswith("PG")}
        self.lose_next_reply = False

    def program(self, name):
        found = shutil.which(name, path=os.environ.get("TRAKORIA_PG_BIN") or os.environ.get("PATH"))
        if not found:
            pytest.fail(f"{name} not found; set TRAKORIA_PG_BIN to a PostgreSQL 17+ bin folder")
        return found

    def start(self):
        quiet = {"env": self.env, "check": True, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL, "timeout": 60}
        subprocess.run([self.program("initdb"), "-D", str(self.data), "-U", "postgres", "-A", "trust",
                        "-E", "UTF8", "--locale=C", "--no-sync"], **quiet)
        options = f"-p {self.port} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off -c shared_buffers=16MB"
        subprocess.run([self.program("pg_ctl"), "start", "-w", "-D", str(self.data), "-l", str(self.log), "-o", options], **quiet)

    def stop(self):
        subprocess.run([self.program("pg_ctl"), "stop", "-w", "-m", "immediate", "-D", str(self.data)], env=self.env,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=60, check=True)

    def sql(self, script, **variables):
        """Run a script; return (output, sqlstate or None)."""
        settings = [part for name, value in variables.items() for part in ("-v", f"{name}={value}")]
        done = subprocess.run(
            [self.program("psql"), "-X", "-q", "-A", "-t", "-h", "127.0.0.1", "-p", str(self.port), "-U", "postgres",
             "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=sqlstate", *settings],
            input=script, env=self.env, capture_output=True, encoding="utf-8", timeout=60)
        if done.returncode == 0:
            return done.stdout.strip(), None
        return "", done.stderr.strip().rsplit(" ", 1)[-1]

    def must(self, script, **variables):
        output, error = self.sql(script, **variables)
        assert error is None, error
        return output

    def as_user(self, user, statement, before_commit="", **variables):
        return self.sql(
            "begin; set local role authenticated; set local request.jwt.claim.sub = :'user';\n"
            f"{statement}\n{before_commit}\ncommit;", user=user, **variables)

    def insert(self, user, row, before_commit=""):
        names = [name.strip() for name in COLUMNS.split(",") if name.strip() in row]
        listed = ", ".join(names)
        return self.as_user(
            user, f"insert into public.transactions ({listed}) select {listed} "
                  "from jsonb_populate_record(null::public.transactions, :'row'::jsonb);",
            before_commit, row=json.dumps(row))[1]

    def send(self, method, url, headers=None, json=None, **_):
        """Takes the place of the HTTP call to PostgREST."""
        parts, user = urlsplit(url), headers["Authorization"].removeprefix("Bearer ")
        table = parts.path.rsplit("/", 1)[-1]
        if method == "POST":
            assert table == "transactions"
            error = self.insert(user, json)
            if error:
                return Reply(STATUS_FOR.get(error, 400), {"code": error, "message": "synthetic"})
            if self.lose_next_reply:
                self.lose_next_reply = False
                raise requests.Timeout("synthetic: committed, but the reply was lost")
            return Reply(201, [])
        assert method == "GET" and table in {"categories", "transactions"}
        wanted = parse_qs(parts.query).get("id", ["eq."])[0].removeprefix("eq.")
        only = "where t.id = :'wanted'::uuid" if wanted else ""
        output, error = self.as_user(
            user, f"select coalesce(json_agg(t), '[]') from public.{table} t {only};", wanted=wanted)
        assert error is None, error
        return Reply(200, load_json(output))


load_json = json.loads


@pytest.fixture(scope="module")
def server(tmp_path_factory):
    folder = tmp_path_factory.mktemp("trakoria-pg")
    database = ThrowawayServer(folder)
    database.start()
    try:
        database.must(SUPABASE_STAND_INS)
        for migration in sorted((ROOT / "supabase/migrations").glob("*.sql")):
            database.must(f"begin;\n{migration.read_text(encoding='utf-8')}\ncommit;")
        # The real signup trigger gives both synthetic users their categories.
        database.must("insert into auth.users values (:'a'), (:'b');", a=USER_A, b=USER_B)
        yield database
    finally:
        database.stop()
        shutil.rmtree(folder, ignore_errors=True)


@pytest.fixture
def store(server, monkeypatch):
    server.must("delete from public.transactions;")
    monkeypatch.setenv("SUPABASE_URL", "http://127.0.0.1:9")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "synthetic-anon-key")
    monkeypatch.setattr("backend.postgres.financial._send", server.send)
    sign_in(USER_A)
    yield server
    app.dependency_overrides.clear()


def sign_in(user):
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(user, None, {"sub": user}, user)


def entry(**changes):
    return {"id": str(uuid.uuid4()), "type": "expense", "category": "food", "amount": "120.50",
            "date": "2026-12-24", "note": "Lunch", **changes}


def save(client, body):
    return client.post("/api/secure/transactions", json=body)


def rows(store):
    return load_json(store.must(
        "select coalesce(json_agg(json_build_array(id, user_id, amount::text)), '[]') from public.transactions;"))


def test_schema_has_the_primary_key_and_client_ids_are_permitted(store):
    assert store.must("select pg_get_constraintdef(oid) from pg_constraint "
                      "where conrelid = 'public.transactions'::regclass and contype = 'p';") == "PRIMARY KEY (id)"
    assert store.must("select has_column_privilege('authenticated', 'public.transactions', 'id', 'INSERT');") == "t"


def test_lost_reply_then_saving_again_keeps_one_row(client, store):
    body = entry()
    store.lose_next_reply = True
    assert save(client, body).status_code == 502
    assert rows(store) == [[body["id"], USER_A, "120.50"]]  # it was committed
    assert save(client, body).json() == {"status": "success", "created": False}
    assert len(rows(store)) == 1


def test_simultaneous_saves_with_one_id_keep_one_row(client, store):
    body = entry()
    with ThreadPoolExecutor(max_workers=8) as pool:
        replies = list(pool.map(lambda _: save(client, body), range(16)))
    assert [reply.status_code for reply in replies] == [200] * 16
    assert [reply.json()["created"] for reply in replies].count(True) == 1
    assert len(rows(store)) == 1


@pytest.mark.parametrize("ending, created", [("", False), ("rollback; begin;", True)])
def test_a_save_that_overlaps_an_unfinished_one_waits_for_its_outcome(client, store, ending, created):
    body = entry()
    category = store.must("select id from public.categories where user_id = :'u' and name = 'Food';", u=USER_A)
    unfinished = {"id": body["id"], "user_id": USER_A, "category_id": category, "amount": "120.50",
                  "type": "expense", "transaction_date": "2026-12-24", "note": "Lunch"}
    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(store.insert, USER_A, unfinished, f"select pg_sleep(2); {ending}")
        waiting = "select count(*) from pg_stat_activity where query like '%pg_sleep(2)%' and state = 'active' and pid <> pg_backend_pid();"
        while store.must(waiting) != "1":
            assert not first.done()
        second = pool.submit(save, client, body)
        blocked = "select count(*) from pg_stat_activity where wait_event = 'transactionid';"
        while store.must(blocked) != "1":
            assert not first.done(), "the second save did not wait"
        assert first.result() is None
        assert second.result().json() == {"status": "success", "created": created}
    assert len(rows(store)) == 1


def test_changed_details_are_refused_and_the_row_is_unchanged(client, store):
    body = entry()
    assert save(client, body).json()["created"] is True
    assert save(client, {**body, "amount": "130.00"}).status_code == 409
    assert rows(store) == [[body["id"], USER_A, "120.50"]]


def test_another_users_id_is_refused_and_not_revealed(client, store):
    body = entry()
    save(client, body)
    sign_in(USER_B)
    assert save(client, body).status_code == 409
    assert rows(store) == [[body["id"], USER_A, "120.50"]]


def test_two_genuine_identical_purchases_are_two_rows(client, store):
    assert save(client, entry()).json()["created"] is True
    assert save(client, entry()).json()["created"] is True
    assert len(rows(store)) == 2
