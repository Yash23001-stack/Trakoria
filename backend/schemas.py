import re
import unicodedata
from datetime import date as date_type
from decimal import Decimal, InvalidOperation
from typing import Annotated, Literal

from pydantic import UUID4, AfterValidator, BaseModel, BeforeValidator, Field, model_validator

try:
    from .accounting.money import MAX_AMOUNT_RAW, MAX_AMOUNT_TEXT, validate_amount
except ImportError:  # flat layout (see api.py)
    from accounting.money import MAX_AMOUNT_RAW, MAX_AMOUNT_TEXT, validate_amount


_PLAIN_DECIMAL = re.compile(r"-?[0-9]+(?:\.[0-9]+)?")


def _to_exact_decimal(value):
    """Accept decimal strings ("1300.50"), integers, and JSON numbers.

    JSON numbers are converted through their shortest decimal text, so 100.5
    becomes exactly 100.50 while a binary artefact such as
    0.30000000000000004 keeps its excess digits and is then rejected.
    Booleans are refused. Nothing is ever rounded.
    """
    if isinstance(value, bool) or not isinstance(value, (int, float, str)):
        raise ValueError("Amount must be a number or decimal string.")
    if isinstance(value, str) and len(value) > MAX_AMOUNT_RAW:
        raise ValueError("Amount text is too long.")
    text = repr(value) if isinstance(value, float) else str(value).strip()
    if len(text) > MAX_AMOUNT_TEXT:
        raise ValueError("Amount text is too long.")
    # Plain decimal notation only: no exponent, NaN, Infinity, grouping or symbols.
    # Rejecting here (on the raw input) also keeps the 422 error body JSON-safe.
    if not _PLAIN_DECIMAL.fullmatch(text):
        raise ValueError("Amount must be plain decimal text such as 1300.50.")
    try:
        return Decimal(text)
    except InvalidOperation as exc:  # pragma: no cover - guarded by the pattern
        raise ValueError("Amount must be plain decimal text such as 1300.50.") from exc


# Exact money: at most two decimals, 0.01 to 999,999,999.99, never rounded.
Money = Annotated[Decimal, BeforeValidator(_to_exact_decimal), AfterValidator(validate_amount)]


MAX_CATEGORY_NAME = 30  # also enforced by the database (migration 004)


def _category_name(value):
    """One tidy spelling per name: composed characters and single spaces."""
    if not isinstance(value, str) or len(value) > 200:
        raise ValueError("Category name must be short text.")
    name = " ".join(unicodedata.normalize("NFC", value).split())
    if not 1 <= len(name) <= MAX_CATEGORY_NAME:
        raise ValueError(f"Category name must have 1 to {MAX_CATEGORY_NAME} characters.")
    kinds = [unicodedata.category(character) for character in name]
    # Joiners (Cf) belong to Indian scripts and emoji, but a name needs something visible.
    if any(kind in {"Cc", "Cs", "Co", "Cn"} for kind in kinds) or all(kind[0] in "CZM" for kind in kinds):
        raise ValueError("Category name contains characters that cannot be shown.")
    return name


CategoryName = Annotated[str, BeforeValidator(_category_name)]


class CategoryCreate(BaseModel):
    name: CategoryName
    type: Literal["income", "expense"]


class CategoryUpdate(BaseModel):
    name: CategoryName | None = None
    hidden: bool | None = None

    @model_validator(mode="after")
    def _has_a_change(self):
        if self.name is None and self.hidden is None:
            raise ValueError("Nothing to change.")
        return self


class TransactionCreate(BaseModel):
    # Chosen by the client once per entry and repeated if the user saves again, so
    # an unclear outcome cannot create a second record. Optional for older clients.
    id: UUID4 | None = None
    date: date_type
    category: str = Field(min_length=1)
    amount: Money
    note: str = ""
    type: Literal["income", "expense"]
    chat_id: int = 0


class TransactionUpdate(BaseModel):
    date: date_type | None = None
    category: str | None = Field(default=None, min_length=1)
    amount: Money | None = None
    note: str | None = None
    type: Literal["income", "expense"] | None = None


class BudgetCreate(BaseModel):
    category: str = Field(min_length=1)
    amount: Money
    period: Literal["weekly", "monthly", "yearly", "custom"] = "monthly"
    start_date: date_type
    end_date: date_type | None = None

    @model_validator(mode="after")
    def _custom_has_an_end(self):
        if self.period == "custom" and self.end_date is None:
            raise ValueError("A custom budget needs an end date.")
        return self


class BudgetUpdate(BaseModel):
    category: str | None = Field(default=None, min_length=1)
    amount: Money | None = None
    period: Literal["weekly", "monthly", "yearly", "custom"] | None = None
    start_date: date_type | None = None
    end_date: date_type | None = None  # sent as null: remove the end date

    @model_validator(mode="after")
    def _custom_keeps_an_end(self):
        if self.period == "custom" and "end_date" in self.model_fields_set and self.end_date is None:
            raise ValueError("A custom budget needs an end date.")
        return self
