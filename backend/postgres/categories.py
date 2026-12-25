"""A user's categories: list, add, rename and hide. There is no delete.

Migration 004 holds the rules (own rows, limit, defaults, duplicates). Until it is
applied the list is read-only, so this code can be released before or after it.
"""
from typing import Any
from uuid import UUID

from fastapi import HTTPException

try:
    from ..schemas import CategoryCreate, CategoryUpdate
    from .financial import DuplicateRecord, StorageRejected, SupabaseRestClient, _affected_rows, _json
except ImportError:  # flat layout (see api.py)
    from schemas import CategoryCreate, CategoryUpdate
    from postgres.financial import DuplicateRecord, StorageRejected, SupabaseRestClient, _affected_rows, _json

_COLUMNS = "id,name,type,is_default,hidden"
_UNDEFINED_COLUMN = "42703"
_NOT_PERMITTED = "42501"
_LIMIT_REACHED = "TK001"
_DEFAULT_RENAMED = "TK002"
_RETURN_ROW = {"Content-Type": "application/json", "Prefer": "return=representation"}


def _payload(row: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(row["id"]),
        # Lower case, as transactions and budgets name their category.
        "name": str(row["name"]).lower(),
        "type": row["type"],
        "is_default": row.get("is_default") is True,
        "hidden": row.get("hidden") is True,
    }


def _rows(client: SupabaseRestClient, columns: str = _COLUMNS) -> list[dict[str, Any]]:
    return _json(client.request("GET", f"categories?select={columns}&order=name.asc"))


def _explained(error: StorageRejected) -> HTTPException:
    if error.upstream_code == _LIMIT_REACHED:
        return HTTPException(status_code=409, detail="You already have 50 categories of your own.")
    if error.upstream_code == _DEFAULT_RENAMED:
        return HTTPException(status_code=422, detail="Default categories can be hidden, not renamed.")
    if error.upstream_code in {_UNDEFINED_COLUMN, _NOT_PERMITTED}:
        return HTTPException(status_code=501, detail="Changing categories is not available yet.")
    return error


def list_payload(client: SupabaseRestClient) -> dict[str, Any]:
    try:
        return {"categories": [_payload(row) for row in _rows(client)], "editable": True}
    except StorageRejected as error:
        if error.upstream_code != _UNDEFINED_COLUMN:
            raise
    return {"categories": [_payload(row) for row in _rows(client, "id,name,type,is_default")], "editable": False}


def _set(client: SupabaseRestClient, category_id: str, changes: dict[str, Any]) -> dict[str, Any]:
    try:
        response = client.request(
            "PATCH", f"categories?id=eq.{category_id}&select={_COLUMNS}", headers=_RETURN_ROW, json=changes)
    except StorageRejected as error:
        raise _explained(error) from error
    # RLS limits the change to the user's own rows: someone else's id looks missing.
    return _payload(_affected_rows(response, "Category not found")[0])


def create(client: SupabaseRestClient, category: CategoryCreate) -> dict[str, Any]:
    """Make this category available. Repeating the request is safe.

    A name the user already has is returned instead of duplicated, and shown again
    if it was hidden: either way they can now use it.
    """
    try:
        response = client.request(
            "POST", f"categories?select={_COLUMNS}", headers=_RETURN_ROW,
            json={"user_id": client.user.user_id, "name": category.name, "type": category.type})
        return {"category": _payload(_affected_rows(response, "Category not found")[0]), "created": True}
    except StorageRejected as error:
        raise _explained(error) from error
    except DuplicateRecord:
        existing = next(
            (row for row in map(_payload, _rows(client))
             if row["type"] == category.type and row["name"] == category.name.lower()), None)
        if existing is None:
            raise
        if existing["hidden"]:
            existing = _set(client, existing["id"], {"hidden": False})
        return {"category": existing, "created": False}


def update(client: SupabaseRestClient, category_id: UUID, category: CategoryUpdate) -> dict[str, Any]:
    changes = category.model_dump(exclude_none=True)
    try:
        return {"category": _set(client, str(category_id), changes)}
    except DuplicateRecord as error:
        raise HTTPException(status_code=409, detail="You already have a category with this name.") from error
