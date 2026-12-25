"""Compares the trial API with the current backend, answer for answer.

Starts three servers on this computer only: a synthetic Supabase, the current
FastAPI backend and the trial in Deno. Uses generated data and test keys; never
reads .env files and never contacts the hosted project. Exit code 0 means equal.

    python trials/edge-api/check.py --deno <path to deno> [--keep]
"""
import argparse
import base64
import http.client
import json
import os
import random
import subprocess
import sys
import threading
import time
import uuid
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qsl, unquote, urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric import ec, rsa

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
STORE, CURRENT, TRIAL = 4390, 4394, 4393
URL = f"http://127.0.0.1:{STORE}"
SITE = "http://localhost:5175"
SERVER_ROW_CAP = 1000  # PostgREST's default max_rows

EC_KEY, RSA_KEY = ec.generate_private_key(ec.SECP256R1()), rsa.generate_private_key(65537, 2048)


def number(value, size=None):
    return base64.urlsafe_b64encode(value.to_bytes(size or (value.bit_length() + 7) // 8, "big")).rstrip(b"=").decode()


def key_set():
    point, public = EC_KEY.public_key().public_numbers(), RSA_KEY.public_key().public_numbers()
    return {"keys": [
        {"kty": "EC", "crv": "P-256", "alg": "ES256", "use": "sig", "kid": "ec", "x": number(point.x, 32), "y": number(point.y, 32)},
        {"kty": "RSA", "alg": "RS256", "use": "sig", "kid": "rsa", "n": number(public.n), "e": number(public.e)},
    ]}


def token(sub, key=EC_KEY, alg="ES256", kid="ec", drop=(), **claims):
    now = int(time.time())
    body = {"sub": sub, "aud": "authenticated", "iss": f"{URL}/auth/v1", "iat": now - 5, "exp": now + 7200,
            "email": f"{sub}@example.invalid", **claims}
    return jwt.encode({k: v for k, v in body.items() if k not in drop}, key, alg, {"kid": kid})


CATEGORIES = [{"id": str(uuid.UUID(int=i + 1)), "name": name, "type": kind} for i, (name, kind) in enumerate(
    [("Food", "expense"), ("Rent", "expense"), ("Travel", "expense"), ("Café & Tea", "expense"), ("किराना", "expense"), ("Salary", "income"), ("Bonus", "income")])]


def account(sub):
    """Repeatable random data for one synthetic user: usual sizes, plus one history over the page limit."""
    pick = random.Random(sub)
    count = {"empty": 0, "large": 2600}.get(sub) if sub in ("empty", "large") else pick.choice([1, 12, 60, 250])
    first, span = date(2025, 11, 1), 500
    rows = []
    for _ in range(count):
        category = pick.choice(CATEGORIES)
        day = date(2026, 12, 1) + timedelta(days=pick.randrange(31)) if sub == "large" else first + timedelta(days=pick.randrange(span))
        amount = pick.choice([0.01, 0.1, 9999999999.99, 100, 1300.5, pick.randrange(1, 10_000_000) / 100])
        rows.append({"id": str(uuid.UUID(int=pick.getrandbits(128))), "transaction_date": day.isoformat(), "amount": amount, "type": category["type"],
                     "note": pick.choice([None, "", "Synthetic", 'Quote " and ₹']), "categories": category, "category_id": category["id"]})
    budgets = []
    for _ in range(0 if sub == "empty" else pick.randrange(1, 9)):
        start = date(2025, 6, 1) + timedelta(days=pick.randrange(620))
        period = pick.choice(["weekly", "monthly", "monthly", "yearly", "custom"])
        end = start + timedelta(days=pick.randrange(0, 420)) if period == "custom" or pick.random() < .3 else None
        budgets.append({"id": str(uuid.UUID(int=pick.getrandbits(128))), "amount": pick.randrange(1, 9_000_000) / 100, "period": period,
                        "start_date": start.isoformat(), "end_date": end and end.isoformat(),
                        "categories": None if pick.random() < .05 else pick.choice(CATEGORIES[:5])})
    return {"transactions": rows, "budgets": budgets}


ACCOUNTS, SEEN_AUTH, KEYS_DOWN = {}, set(), threading.Event()


class Store(BaseHTTPRequestHandler):
    """Just enough of PostgREST: ordering, date filters, the row cap and keyset pages."""

    protocol_version = "HTTP/1.1"

    def reply(self, data, status=200, headers=None, raw=None):
        body = raw if raw is not None else json.dumps(data).encode()
        self.send_response(status)
        for name, value in {"Content-Type": "application/json", "Content-Length": str(len(body)), **(headers or {})}.items():
            self.send_header(name, value)
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlsplit(self.path)
        if url.path.endswith("jwks.json"):
            return self.reply({"message": "down"}, 500) if KEYS_DOWN.is_set() else self.reply(key_set())
        bearer = self.headers["Authorization"].removeprefix("Bearer ")
        SEEN_AUTH.add((bearer, self.headers["apikey"]))
        sub = json.loads(base64.urlsafe_b64decode(bearer.split(".")[1] + "=="))["sub"]
        if sub == "refused":
            return self.reply({"code": "42501", "message": "private upstream detail"}, 403)
        if sub == "garbled":
            return self.reply(None, raw=b"<html>not json</html>")
        if sub == "shapeless":
            return self.reply({"unexpected": True})
        table, query = url.path.rsplit("/", 1)[1], parse_qsl(url.query, keep_blank_values=True)
        rows, sort = ACCOUNTS.setdefault(sub, account(sub))[table], "transaction_date" if table == "transactions" else "start_date"
        for name, value in query:
            if name == "transaction_date":
                rows = [r for r in rows if (r[name] >= value[4:] if value.startswith("gte.") else r[name] < value[3:])]
        rows = sorted(rows, key=lambda r: (r[sort], r["id"]), reverse=True)
        total = len(rows)
        for name, value in query:
            if name == "or":
                last_day, last_id = value.split(".lt.", 1)[1].split(",", 1)[0], unquote(value).rsplit("id.lt.", 1)[1].rstrip(")")
                rows = [r for r in rows if (r[sort], r["id"]) < (last_day, last_id)]
        lean = "category_id" in dict(query)["select"]
        hide = {"categories", "note"} if lean else {"category_id"}
        page = [{k: v for k, v in r.items() if k not in hide} for r in rows[:SERVER_ROW_CAP]]
        count = {"Content-Range": f"0-{len(page) - 1}/{total}" if page else "*/0"} if self.headers.get("Prefer") else {}
        self.reply(page, headers=count)

    def log_message(self, *args):
        pass


class QuietServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        # Stopping a server closes its idle connections; anything else is a real fault.
        if not isinstance(sys.exc_info()[1], ConnectionError):
            super().handle_error(request, client_address)


def ask(port, path, headers=None, method="GET"):
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
    connection.request(method, path, headers=headers or {})
    response = connection.getresponse()
    text = response.read().decode()
    try:
        text = json.loads(text)
    except ValueError:
        pass
    keep = ("Cache-Control", "WWW-Authenticate", "Access-Control-Allow-Origin")
    return response.status, text, {name: response.getheader(name) for name in keep}


def cases():
    data = "/api/secure/data?month={}&today={}".format
    signed = lambda t, origin=SITE: {"Authorization": f"Bearer {t}", "Origin": origin}
    users = [f"user{i}" for i in range(60)] + ["empty", "large"]
    months = [("2026-12", "2026-12-25"), ("2026-11", "2026-12-25"), ("2027-01", "2026-12-25"), ("2026-03", "2026-03-01"), ("2028-02", "2028-02-29")]
    for user in users:
        for month, today in months:
            yield f"{user} {month}", data(month, today), signed(token(user))
    now, current = int(time.time()), data("2026-12", "2026-12-25")
    good = token("user1")
    head, body, signature = good.split(".")
    other = base64.urlsafe_b64encode(json.dumps({"sub": "user2"}).encode()).rstrip(b"=").decode()
    unsigned = base64.urlsafe_b64encode(b'{"alg":"none","kid":"ec"}').rstrip(b"=").decode()
    bad = {
        "RS256 is accepted": token("user1", RSA_KEY, "RS256", "rsa"), "expired": token("user1", exp=now - 60),
        "expired and wrong audience": token("user1", exp=now - 60, aud="other"), "not yet valid": token("user1", nbf=now + 600),
        "issued in the future": token("user1", iat=now + 600), "wrong audience": token("user1", aud="other"),
        "audience list": token("user1", aud=["other", "authenticated"]), "wrong issuer": token("user1", iss="https://evil.example/auth/v1"),
        "no expiry": token("user1", drop=["exp"]), "no subject": token("user1", drop=["sub"]), "blank subject": token(" "),
        "no audience": token("user1", drop=["aud"]), "no email": token("user1", drop=["email"]),
        "foreign key": token("user1", ec.generate_private_key(ec.SECP256R1())), "unknown key id": token("user1", kid="zz"),
        "key of another type": token("user1", kid="rsa"), "shared secret": token("user1", "x" * 40, "HS256"),
        "unsigned": f"{unsigned}.{body}.", "changed user": f"{head}.{other}.{signature}", "cut": good[:-6], "words": "abc", "three words": "a.b.c",
    }
    for name, value in bad.items():
        yield name, "/api/auth/me", signed(value)
        yield name, current, signed(value)
    for header in (None, "Bearer", "Bearer ", "Bearer  ", "Basic x", f"bearer {good}"):
        yield f"header {str(header)[:9]!r}", current, {} if header is None else {"Authorization": header}
    for month, today in [("2026-13", "2026-12-25"), ("2026-12", "2026-02-30"), ("0000-01", "2026-12-25"), ("9999-12", "2026-12-25"), ("2026-1", "x"), ("", "")]:
        yield f"dates {month} {today}", data(month, today), signed(good)
    yield "one date only", "/api/secure/data?month=2026-12", signed(good)
    yield "foreign site", current, signed(good, "https://evil.example")
    yield "unknown path", "/api/secure/nope", signed(good)
    for user in ("refused", "garbled", "shapeless"):
        yield f"storage {user}", current, signed(token(user))


def start(command, port, **extra):
    env = {k: v for k, v in os.environ.items() if not k.startswith(("SUPABASE", "DATABASE"))}
    env.update(SUPABASE_URL=URL, SUPABASE_ANON_KEY="synthetic-anon-key", CORS_ORIGINS=SITE, PORT=str(port), PYTHONDONTWRITEBYTECODE="1", **extra)
    process = subprocess.Popen(command, cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            if ask(port, "/healthz")[0] == 200:
                return process
        except OSError:
            time.sleep(.2)
    process.kill()
    raise SystemExit(f"Nothing answered on port {port}.")


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--deno", default="deno")
    options.add_argument("--keep", help="keep serving afterwards and write test tokens to this file")
    options = options.parse_args()
    sys.stdout.reconfigure(encoding="utf-8")
    store = QuietServer(("127.0.0.1", STORE), Store)
    threading.Thread(target=store.serve_forever, daemon=True).start()
    running = []
    try:
        running.append(start([sys.executable, "-m", "uvicorn", "backend.api:app", "--host", "127.0.0.1", "--port", str(CURRENT)], CURRENT))
        trial = [options.deno, "run", "--no-lock", "--allow-net=127.0.0.1", "--allow-env", str(HERE / "deno.ts")]
        running.append(start(trial, TRIAL))
        total = different = known = 0
        for name, path, headers in cases():
            total += 1
            SEEN_AUTH.clear()
            expected = ask(CURRENT, path, headers)
            sent, _ = set(SEEN_AUTH), SEEN_AUTH.clear()
            actual = ask(TRIAL, path, headers)
            # BUG-042: the current API fails (500) on a forged token that names a key of another type.
            if name == "key of another type" and expected[0] == 500 and actual[0] == 401 and not sent and not SEEN_AUTH:
                known += 1
            elif expected != actual or sent != SEEN_AUTH:
                different += 1
                print(f"DIFFERENT {name}\n  current {str(expected)[:300]}\n  trial   {str(actual)[:300]}")
        # Signing keys unavailable: a fresh process of each must refuse access without calling the session expired.
        KEYS_DOWN.set()
        for process in running:
            process.kill()
            process.wait()
        running[:] = [start([sys.executable, "-m", "uvicorn", "backend.api:app", "--host", "127.0.0.1", "--port", str(CURRENT)], CURRENT), start(trial, TRIAL)]
        down = [ask(port, "/api/auth/me", {"Authorization": f"Bearer {token('user1')}"}) for port in (CURRENT, TRIAL)]
        total += 1
        if down[0] != down[1] or down[0][0] != 503:
            different += 1
            print("DIFFERENT signing keys down", down)
        KEYS_DOWN.clear()
        print(f"{total} comparisons, {different} different, {known} known (BUG-042)")
        if options.keep:
            Path(options.keep).write_text(json.dumps({name: token(name) for name in ("empty", "user1", "large")}))
            print("Serving. Stop with Ctrl+C.")
            threading.Event().wait()
        return 1 if different else 0
    finally:
        for process in running:
            process.kill()


if __name__ == "__main__":
    raise SystemExit(main())
