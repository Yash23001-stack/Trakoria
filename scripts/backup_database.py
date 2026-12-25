"""Back up Trakoria's data and prove the copy can be restored. Reads the database only.

    python scripts/backup_database.py --host <pooler host> --user <postgres.project-ref> --folder <private folder>

Asks for the database password; it is never printed, stored or put on a command line.
The structure lives in supabase/migrations, so only data is copied: accounts, categories,
transactions and budgets, all from one moment. Each copy is then restored into a temporary
PostgreSQL server on this computer, counted and checked; that server is deleted afterwards.

The file holds every tester's finances, email address and password hash. Keep it private,
never inside the repository or a shared folder.
"""
import argparse
import getpass
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TABLES = ("auth.users", "auth.identities", "public.categories", "public.transactions", "public.budgets")
DEFAULT_PROGRAMS = r"C:\Program Files\PostgreSQL\18\bin"
STAND_INS = """
create role anon nologin; create role authenticated nologin;
create role service_role nologin bypassrls; create role authenticator nologin noinherit;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
"""
PROBLEMS = """
select count(*) from (
  select user_id from public.categories union all select user_id from public.transactions
  union all select user_id from public.budgets) owned
where not exists (select 1 from auth.users u where u.id = owned.user_id)
union all
select count(*) from (
  select user_id, category_id from public.transactions union all select user_id, category_id from public.budgets) used
where not exists (select 1 from public.categories c where c.id = used.category_id and c.user_id = used.user_id);
"""


class BackupError(Exception):
    pass


def program(name: str) -> str:
    found = shutil.which(name, path=os.environ.get("TRAKORIA_PG_BIN") or DEFAULT_PROGRAMS) or shutil.which(name)
    if not found:
        raise BackupError(f"{name} was not found. Set TRAKORIA_PG_BIN to the PostgreSQL bin folder.")
    return found


def run(command: list[str], env: dict[str, str], text: str | None = None) -> str:
    done = subprocess.run(command, env=env, input=text, capture_output=True, encoding="utf-8", timeout=600)
    if done.returncode != 0:
        raise BackupError(f"{Path(command[0]).stem} failed: {done.stderr.strip()[:500]}")
    return done.stdout


def clean_environment() -> dict[str, str]:
    """No inherited PG* setting may point a command at another server."""
    return {key: value for key, value in os.environ.items() if not key.upper().startswith("PG")}


def dump(connection: dict[str, str], target: Path) -> None:
    env = {**clean_environment(), **connection}
    tables = [part for table in TABLES for part in ("--table", table)]
    run([program("pg_dump"), "--format=custom", "--data-only", "--no-owner", "--no-privileges", *tables, "--file", str(target)], env)


def contents(file: Path) -> tuple[dict[str, int], dict[str, list[str]]]:
    """Rows and columns per table, as written in the backup file."""
    script = run([program("pg_restore"), "--data-only", "--file=-", str(file)], clean_environment())
    rows, columns, current = {}, {}, None
    for line in script.split("\n"):
        start = re.match(r'COPY (\w+\.\w+) \((.*)\) FROM stdin;$', line)
        if start:
            current = start.group(1)
            rows[current], columns[current] = 0, start.group(2).split(", ")
        elif line == "\\.":
            current = None
        elif current:
            rows[current] += 1
    if set(rows) != set(TABLES):
        raise BackupError(f"The backup is incomplete. Missing: {', '.join(sorted(set(TABLES) - set(rows)))}")
    return rows, columns


def verify(file: Path) -> dict[str, int]:
    """Restore into a temporary local server and compare. Raises when anything is missing."""
    expected, columns = contents(file)
    with tempfile.TemporaryDirectory(prefix="trakoria-restore-") as folder:
        data = Path(folder) / "data"
        with socket.socket() as probe:
            probe.bind(("127.0.0.1", 0))
            port = str(probe.getsockname()[1])
        env = clean_environment()
        quiet = {"env": env, "check": True, "stdout": subprocess.DEVNULL, "stderr": subprocess.DEVNULL, "timeout": 120}
        subprocess.run([program("initdb"), "-D", str(data), "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C", "--no-sync"], **quiet)
        options = f"-p {port} -c listen_addresses=127.0.0.1 -c unix_socket_directories= -c fsync=off"
        subprocess.run([program("pg_ctl"), "start", "-w", "-D", str(data), "-l", str(Path(folder) / "log"), "-o", options], **quiet)
        try:
            where = ["-h", "127.0.0.1", "-p", port, "-U", "postgres", "-d", "postgres"]
            psql = [program("psql"), "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", *where]
            # Supabase owns the real account tables; text columns are enough to prove the data is all there.
            accounts = "".join(
                f"create table {table} ({', '.join(name + (' uuid primary key' if name == 'id' else ' text') for name in columns[table])});\n"
                for table in TABLES if table.startswith("auth."))
            run(psql, env, STAND_INS + accounts)
            for path in sorted((ROOT / "supabase" / "migrations").glob("*.sql")):
                run(psql, env, f"begin;\n{path.read_text(encoding='utf-8')}\ncommit;")
            run([program("pg_restore"), "--data-only", "--disable-triggers", "--exit-on-error", *where, str(file)], env)
            restored = {table: int(run(psql, env, f"select count(*) from {table};")) for table in TABLES}
            problems = sum(map(int, run(psql, env, PROBLEMS).split()))
        finally:
            subprocess.run([program("pg_ctl"), "stop", "-w", "-m", "immediate", "-D", str(data)], **quiet)
    if restored != expected:
        raise BackupError(f"The restored copy differs. In the file: {expected}. Restored: {restored}.")
    if problems:
        raise BackupError(f"{problems} restored rows have no matching account or category.")
    return restored


def backup(connection: dict[str, str], folder: Path) -> tuple[Path, dict[str, int]]:
    folder = folder.resolve()
    if any((parent / ".git").exists() for parent in (folder, *folder.parents)):
        raise BackupError("Choose a folder outside every Git repository: backups hold private data.")
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"trakoria-{datetime.now():%Y%m%d-%H%M%S}.dump"
    unproven = target.with_suffix(".unverified")
    dump(connection, unproven)
    counts = verify(unproven)
    unproven.rename(target)  # only a copy that was restored gets the final name
    return target, counts


def main() -> int:
    options = argparse.ArgumentParser(description="Back up Trakoria's data and prove the copy can be restored.")
    options.add_argument("--host", required=True, help="Session pooler host from Supabase > Connect")
    options.add_argument("--user", required=True, help="Session pooler user, such as postgres.<project-ref>")
    options.add_argument("--port", default="5432")
    options.add_argument("--folder", required=True, type=Path)
    chosen = options.parse_args()
    connection = {
        "PGHOST": chosen.host, "PGPORT": chosen.port, "PGUSER": chosen.user, "PGDATABASE": "postgres",
        "PGPASSWORD": getpass.getpass("Database password: "), "PGSSLMODE": "require", "PGCONNECT_TIMEOUT": "20",
    }
    try:
        file, counts = backup(connection, chosen.folder)
    except BackupError as error:
        print(f"BACKUP FAILED. {error}", file=sys.stderr)
        return 1
    print(f"Backup written and test-restored: {file}")
    for table, count in counts.items():
        print(f"  {table:22} {count} rows")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
