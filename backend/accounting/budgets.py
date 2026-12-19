"""Pure, owner-scoped accounting inputs; callers must supply complete data.

No SQL totals, lifecycle/history enforcement, or ownership authorization is
provided here. A resolved window is an explicit caller assertion of reviewed
applicability, never an inferred interpretation of a legacy null end date.
"""

from calendar import monthrange
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, localcontext
from typing import Literal

from .dates import DateContext, DateWindow, month_window, require_date
from .money import exact_context, validate_amount, validate_budget_limit


MAX_IDENTIFIER_LENGTH = 128


def require_identifier(value: str) -> None:
    """Identifiers are compared exactly, so "cat-a " must not pass as "cat-a".

    Requires a nonblank string without surrounding whitespace and of bounded
    length. Database UUIDs and the "uncategorized" fallback satisfy this.
    """
    if (not isinstance(value, str) or not value.strip() or value != value.strip()
            or len(value) > MAX_IDENTIFIER_LENGTH):
        raise ValueError("A nonempty, unpadded stable identifier is required.")


_identifier = require_identifier


@dataclass(frozen=True)
class Transaction:
    id: str
    category_id: str
    transaction_date: date
    amount: Decimal
    type: Literal["expense", "income"]
    category_name: str = ""  # Display only; never used for matching.

    def __post_init__(self) -> None:
        _identifier(self.id)
        _identifier(self.category_id)
        require_date(self.transaction_date)
        validate_amount(self.amount)
        if self.type not in ("expense", "income"):
            raise ValueError("Unsupported transaction type.")


@dataclass(frozen=True)
class ResolvedMonthlyBudget:
    """Reviewed month-aligned applicability, with an explicitly ongoing end."""

    id: str
    category_id: str
    amount: Decimal
    start_month: date
    end_month_exclusive: date | None

    def __post_init__(self) -> None:
        _identifier(self.id)
        _identifier(self.category_id)
        validate_budget_limit(self.amount)
        require_date(self.start_month)
        if self.start_month.day != 1:
            raise ValueError("Resolved monthly starts must be month-aligned.")
        if self.end_month_exclusive is not None:
            require_date(self.end_month_exclusive)
            if (
                self.end_month_exclusive.day != 1
                or self.end_month_exclusive <= self.start_month
            ):
                raise ValueError("Resolved monthly ends must be later month boundaries.")


@dataclass(frozen=True)
class LegacyBudget:
    id: str
    category_id: str
    amount: Decimal
    period: str
    start_date: date
    end_date: date | None

    def __post_init__(self) -> None:
        _identifier(self.id)
        _identifier(self.category_id)
        validate_budget_limit(self.amount)
        require_date(self.start_date)
        if not isinstance(self.period, str) or not self.period:
            raise ValueError("Budget period is required.")
        if self.end_date is not None:
            require_date(self.end_date)
            if self.end_date < self.start_date:
                raise ValueError("Legacy end precedes start.")


@dataclass(frozen=True)
class ReviewIssue:
    code: str
    source_budget_ids: tuple[str, ...]


@dataclass(frozen=True)
class CategoryBalance:
    category_id: str
    source_budget_id: str
    window: DateWindow
    limit: Decimal
    spent: Decimal
    remaining: Decimal


@dataclass(frozen=True)
class MonthlyAccounting:
    status: Literal["resolved", "no_monthly_budgets", "review_required", "incomplete"]
    window: DateWindow
    balances: tuple[CategoryBalance, ...] = ()
    issues: tuple[ReviewIssue, ...] = ()
    left_in_budgets: Decimal | None = None
    budgeted_category_spending: Decimal | None = None
    outside_monthly_budgets: Decimal | None = None
    total_monthly_spent: Decimal | None = None


def _legacy_issue(row: LegacyBudget) -> ReviewIssue | None:
    if row.period == "custom":
        return None  # Independent view, never a monthly allocation.
    if row.period != "monthly":
        return ReviewIssue("unsupported_period", (row.id,))
    # Even finite aligned rows need an explicit interpretation: their dates do
    # not prove whether the stored limit was monthly-recurring or one-off.
    if row.end_date is None:
        code = "ambiguous_null_end"
    elif (
        row.start_date.day != 1
        or row.end_date.day != monthrange(row.end_date.year, row.end_date.month)[1]
    ):
        code = "ambiguous_month_boundaries"
    else:
        code = "legacy_mapping_required"
    return ReviewIssue(code, (row.id,))


def _legacy_overlaps(rows: Sequence[ResolvedMonthlyBudget | LegacyBudget]) -> list[ReviewIssue]:
    """Flag intersecting finite candidate dates, without inferring recurrence."""
    finite = [
        row for row in rows
        if isinstance(row, LegacyBudget)
        and row.period == "monthly"
        and row.end_date is not None
    ]
    issues = []
    for index, left in enumerate(finite):
        for right in finite[index + 1:]:
            if (
                left.category_id == right.category_id
                and left.start_date <= right.end_date
                and right.start_date <= left.end_date
            ):
                issues.append(ReviewIssue("overlapping_legacy_candidates", (left.id, right.id)))
    return issues


def calculate_monthly(
    context: DateContext,
    transactions: Sequence[Transaction],
    budgets: Sequence[ResolvedMonthlyBudget | LegacyBudget],
    *,
    transactions_complete: bool,
    budgets_complete: bool,
) -> MonthlyAccounting:
    """Return exact balances, or no totals when completeness/review fails.

    Malformed records/types and duplicate source IDs raise ValueError before
    totals are calculated. Completeness flags are required caller assertions.
    Legacy rows require mapping; pass ResolvedMonthlyBudget only after review.
    """
    if not isinstance(context, DateContext):
        raise ValueError("Explicit DateContext required.")
    window = month_window(context.selected_month)
    if type(transactions_complete) is not bool or type(budgets_complete) is not bool:
        raise ValueError("Completeness must be explicit booleans.")
    if not transactions_complete or not budgets_complete:
        return MonthlyAccounting("incomplete", window)
    if not isinstance(transactions, Sequence) or not isinstance(budgets, Sequence):
        raise ValueError("Complete inputs must be explicitly supplied sequences.")
    if any(not isinstance(txn, Transaction) for txn in transactions):
        raise ValueError("Expected validated Transaction records.")
    if any(not isinstance(row, (ResolvedMonthlyBudget, LegacyBudget)) for row in budgets):
        raise ValueError("Expected validated budget records.")
    if len({txn.id for txn in transactions}) != len(transactions):
        raise ValueError("Duplicate transaction IDs.")
    if len({row.id for row in budgets}) != len(budgets):
        raise ValueError("Duplicate budget IDs.")
    issues = _legacy_overlaps(budgets)
    active: dict[str, ResolvedMonthlyBudget] = {}
    for row in budgets:
        if isinstance(row, LegacyBudget):
            issue = _legacy_issue(row)
            if issue:
                issues.append(issue)
            continue
        if row.start_month <= window.start and (
            row.end_month_exclusive is None or window.start < row.end_month_exclusive
        ):
            if row.category_id in active:
                issues.append(ReviewIssue(
                    "overlapping_monthly_budgets", (active[row.category_id].id, row.id)
                ))
            else:
                active[row.category_id] = row
    if issues:
        return MonthlyAccounting("review_required", window, issues=tuple(issues))
    # Fully explicit context: precision, exponent range, rounding and traps are
    # never inherited from the caller (see money.exact_context).
    with localcontext(exact_context(len(transactions) + len(budgets))):
        spent: dict[str, Decimal] = {}
        for txn in transactions:
            if txn.type == "expense" and window.contains(txn.transaction_date):
                spent[txn.category_id] = spent.get(txn.category_id, Decimal(0)) + txn.amount
        balances = tuple(
            CategoryBalance(
                category, row.id, window, row.amount,
                spent.get(category, Decimal(0)),
                row.amount - spent.get(category, Decimal(0)),
            )
            for category, row in sorted(active.items())
        )
        budgeted = sum((balance.spent for balance in balances), Decimal(0))
        outside = sum(
            (amount for category, amount in spent.items() if category not in active),
            Decimal(0),
        )
        left = sum((balance.remaining for balance in balances), Decimal(0)) if active else None
        return MonthlyAccounting(
            "resolved" if active else "no_monthly_budgets", window,
            balances=balances, left_in_budgets=left,
            budgeted_category_spending=budgeted, outside_monthly_budgets=outside,
            total_monthly_spent=budgeted + outside,
        )
