"""Start file for Vercel, which looks for `app` in a file with this name (docs/VERCEL_API_TRIAL.md).

Render does not use it. Vercel's root folder is `backend`, so modules are imported without the package name.
"""
from api import app

__all__ = ["app"]
