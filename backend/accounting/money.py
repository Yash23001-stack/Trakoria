"""Exact money parsing. Invalid inputs raise MoneyValidationError (ValueError)."""

import re
from decimal import (
    MAX_EMAX,
    MIN_EMIN,
    ROUND_HALF_EVEN,
    Context,
    Decimal,
    DivisionByZero,
    Inexact,
    InvalidOperation,
    Overflow,
    Rounded,
)

MAX_AMOUNT = Decimal("999999999.99")
# Input-size bounds, checked before any regex or Decimal work. The longest valid
# amount ("₹ 99,99,99,999.99") is far shorter; padding is allowed up to the raw cap.
MAX_AMOUNT_TEXT = 32
MAX_AMOUNT_RAW = 64
CONFIRMATION_THRESHOLD = Decimal("100000.00")
_CANONICAL = re.compile(r"(?:0|[1-9][0-9]*)\.[0-9]{2}")
_HUMAN = re.compile(
    r"(?:[0-9]+|[1-9][0-9]{0,2}(?:,[0-9]{3})+|"
    r"[1-9][0-9]?(?:,[0-9]{2})*,[0-9]{3})(?:\.[0-9]{1,2})?"
)


class MoneyValidationError(ValueError):
    """The value is not exact, supported money."""


def exact_context(item_count: int) -> Context:
    """Return a fully explicit Decimal context for summing validated amounts.

    Nothing is inherited from the caller's context. Precision covers the
    largest aggregate of item_count individually bounded amounts, the exponent
    range is the widest available, and any rounding, inexact result, overflow
    or invalid operation raises instead of silently changing a total.
    """
    if not isinstance(item_count, int) or isinstance(item_count, bool) or item_count < 0:
        raise ValueError("item_count must be a nonnegative integer.")
    return Context(
        prec=max(28, 12 + len(str(item_count + 1))),
        rounding=ROUND_HALF_EVEN,
        Emax=MAX_EMAX,
        Emin=MIN_EMIN,
        capitals=1,
        clamp=0,
        flags=[],
        traps=[InvalidOperation, DivisionByZero, Overflow, Inexact, Rounded],
    )


def _exact_decimal(value: Decimal) -> Decimal:
    if not isinstance(value, Decimal) or not value.is_finite():
        raise MoneyValidationError("Money must be a finite Decimal.")
    if value.as_tuple().exponent < -2:
        raise MoneyValidationError("Money allows at most two fractional digits.")
    return value


def validate_amount(value: Decimal, *, positive: bool = True) -> Decimal:
    """Validate an individual amount, without rounding; return the same Decimal.

    Positive transaction/budget amounts follow the existing schemas. Setting
    positive=False permits zero for generic nonnegative input, never negatives.
    """
    _exact_decimal(value)
    if value < 0 or (positive and value == 0) or value > MAX_AMOUNT:
        raise MoneyValidationError("Amount is outside the supported range.")
    return value


def parse_canonical(value: str, *, positive: bool = True) -> Decimal:
    """Parse strict API text (no symbol/grouping/sign; exactly two decimals)."""
    if not isinstance(value, str) or len(value) > MAX_AMOUNT_TEXT or not _CANONICAL.fullmatch(value):
        raise MoneyValidationError("Expected a canonical decimal string.")
    return validate_amount(Decimal(value), positive=positive)


def parse_human(value: str, *, positive: bool = True) -> Decimal:
    """Parse complete Indian/international grouping or ungrouped human input.

    Surrounding whitespace and whitespace after one leading rupee symbol are
    allowed. Commas are removed only after the complete format is validated.
    """
    if not isinstance(value, str):
        raise MoneyValidationError("Expected monetary text.")
    if len(value) > MAX_AMOUNT_RAW:
        raise MoneyValidationError("Monetary input is too long.")
    text = value.strip()
    if len(text) > MAX_AMOUNT_TEXT:
        raise MoneyValidationError("Monetary input is too long.")
    if text.startswith("₹"):
        text = text[1:].lstrip()
    if not _HUMAN.fullmatch(text):
        raise MoneyValidationError("Invalid monetary input or grouping.")
    return validate_amount(Decimal(text.replace(",", "")), positive=positive)


def validate_budget_limit(value: Decimal) -> Decimal:
    """Budget limits are strictly positive individual amounts."""
    return validate_amount(value)


def format_canonical(value: Decimal) -> str:
    """Format exact values, including signed/unbounded aggregate balances.

    Reject excess precision instead of rounding it. Normalize negative zero.
    """
    _exact_decimal(value)
    return format(Decimal(0) if value == 0 else value, ".2f")


def requires_confirmation(value: Decimal) -> bool:
    """Return whether a valid positive transaction exceeds ₹1,00,000."""
    return validate_amount(value) > CONFIRMATION_THRESHOLD
