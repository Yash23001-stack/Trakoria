"""Vercel runs the API from inside `backend`, where the package name does not exist."""
import json
import os
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
LIST_ROUTES = "import json; from index import app; print(json.dumps(sorted([r.path, sorted(r.methods)] for r in app.routes if hasattr(r, 'methods'))))"


def test_starts_from_its_own_folder_with_the_same_routes():
    from backend.api import app

    env = {**os.environ, "PYTHONPATH": "", "PYTHONDONTWRITEBYTECODE": "1"}
    result = subprocess.run([sys.executable, "-c", LIST_ROUTES], cwd=BACKEND, env=env, capture_output=True, text=True, timeout=60)
    assert result.returncode == 0, result.stderr
    expected = sorted([route.path, sorted(route.methods)] for route in app.routes if hasattr(route, "methods"))
    assert json.loads(result.stdout.splitlines()[-1]) == expected


def test_vercel_settings_name_the_start_file_and_deploy_only_main():
    settings = json.loads((BACKEND / "vercel.json").read_text(encoding="utf-8"))
    assert all((BACKEND / name).is_file() for name in settings["functions"])
    assert [branch for branch, on in settings["git"]["deploymentEnabled"].items() if on] == ["main"]
    assert len(settings["regions"]) == 1  # the free plan allows one
