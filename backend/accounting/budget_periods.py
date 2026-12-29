"""Calendar-aligned budget periods for a viewed month (decision 2026-12-19).

Rules, all evaluated against an explicit DateContext (never the clock):

* Reference day: the caller's local date when it falls inside the viewed
  month, otherwise the last day of the viewed month.
* monthly: the viewed calendar month.
* weekly:  the Monday-Sunday week containing the reference day.
* yearly:  the calendar year containing the reference day.
* custom:  the budget's whole start..end window (open-ended when end is null).
* Every period is clipped to the budget's own inclusive start/end dates. A
  budget whose clipped period is empty is inactive and counts nothing.
* Spend is the sum of expense transactions in the budget's category (matched
  by category id) whose date falls inside the clipped period.

The month summary implements "Left to spend = budgeted categories only":
active monthly budgets minus their spend, with expenses outside those budgets
reported separately. Weekly, yearly and custom budgets are excluded from it.
Two monthly budgets may share a category: their limits are added together, but
each expense is counted once, either inside or outside the budgets (BUG-051,
BUG-054). Each budget's own result still counts every expense it covers.
"""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, localcontext
from typing import Literal

from .dates import DateContext, DateWindow, month_window, require_date
from .budgets import require_identifier
from .money import MoneyValidationError, exact_context

Period = Literal["weekly", "monthly", "yearly", "custom"]
_PERIODS = ("weekly", "monthly", "yearly", "custom")
_OPEN_END = date(9999, 12, 31)


def _stored_amount(value: Decimal) -> Decimal:
    """Stored rows: exact, finite, positive, at most two decimals.

    Unlike API input validation there is no upper limit here, so a legal
    numeric(12,2) row above the input maximum can never break a read.
    """
    if not isinstance(value, Decimal) or not value.is_finite() or value <= 0:
        raise MoneyValidationError("Stored amount must be a positive finite Decimal.")
    if value.as_tuple().exponent < -2:
        raise MoneyValidationError("Stored amount has more than two decimals.")
    return value


@dataclass(frozen=True)
class BudgetRule:
    id: str
    category_id: str
    amount: Decimal
    period: Period
    start_date: date
    end_date: date | None  # inclusive

    def __post_init__(self) -> None:
        require_identifier(self.id)
        require_identifier(self.category_id)
        _stored_amount(self.amount)
        if self.period not in _PERIODS:
            raise ValueError("Unsupported budget period.")
        require_date(self.start_date)
        if self.end_date is not None:
            require_date(self.end_date)
            if self.end_date < self.start_date:
                raise ValueError("Budget end date precedes its start date.")


@dataclass(frozen=True)
class Entry:
    category_id: str
    transaction_date: date
    amount: Decimal
    type: Literal["expense", "income"]

    def __post_init__(self) -> None:
        require_identifier(self.category_id)
        require_date(self.transaction_date)
        _stored_amount(self.amount)
        if self.type not in ("expense", "income"):
            raise ValueError("Unsupported transaction type.")


@dataclass(frozen=True)
class BudgetPeriodResult:
    budget_id: str
    active: bool
    window: DateWindow | None  # clipped; None when inactive
    spent: Decimal
    remaining: Decimal
    spent_after_today: Decimal  # the part of spent dated after local_date


@dataclass(frozen=True)
class MonthSummary:
    month_window: DateWindow
    income: Decimal
    expenses: Decimal
    monthly_budget_total: Decimal
    monthly_budget_spent: Decimal
    left_to_spend: Decimal
    spent_outside_budgets: Decimal
    overlapping_budget_ids: tuple[str, ...]


def reference_day(context: DateContext) -> date:
    window = month_window(context.selected_month)
    if window.contains(context.local_date):
        return context.local_date
    return window.end_exclusive - timedelta(days=1)


def _period_bounds(period: Period, context: DateContext, rule: BudgetRule) -> tuple[date, date]:
    if period == "monthly":
        window = month_window(context.selected_month)
        return window.start, window.end_exclusive
    ref = reference_day(context)
    if period == "weekly":
        monday = ref - timedelta(days=ref.weekday())
        return monday, monday + timedelta(days=7)
    if period == "yearly":
        return date(ref.year, 1, 1), date(ref.year + 1, 1, 1)
    end = rule.end_date + timedelta(days=1) if rule.end_date else _OPEN_END
    return rule.start_date, end


def budget_window(context: DateContext, rule: BudgetRule) -> DateWindow | None:
    """Return the clipped calendar period for rule, or None when inactive."""
    start, end = _period_bounds(rule.period, context, rule)
    start = max(start, rule.start_date)
    if rule.end_date is not None:
        end = min(end, rule.end_date + timedelta(days=1))
    return DateWindow(start, end) if start < end else None


def evaluate(
    context: DateContext,
    budgets: Sequence[BudgetRule],
    entries: Sequence[Entry],
) -> tuple[tuple[BudgetPeriodResult, ...], MonthSummary]:
    if not isinstance(context, DateContext):
        raise ValueError("Explicit DateContext required.")
    if any(not isinstance(b, BudgetRule) for b in budgets) or any(not isinstance(e, Entry) for e in entries):
        raise ValueError("Expected validated BudgetRule and Entry records.")
    if len({b.id for b in budgets}) != len(budgets):
        raise ValueError("Duplicate budget IDs.")

    month = month_window(context.selected_month)
    with localcontext(exact_context(len(budgets) + len(entries))):
        results = []
        for rule in budgets:
            window = budget_window(context, rule)
            covered = [
                e for e in entries
                if window is not None and e.type == "expense"
                and e.category_id == rule.category_id and window.contains(e.transaction_date)
            ]
            spent = sum((e.amount for e in covered), Decimal(0))
            later = sum((e.amount for e in covered if e.transaction_date > context.local_date), Decimal(0))
            results.append(BudgetPeriodResult(rule.id, window is not None, window, spent, rule.amount - spent, later))

        monthly = [(rule, r) for rule, r in zip(budgets, results) if rule.period == "monthly" and r.active]
        seen: dict[str, str] = {}
        overlapping: list[str] = []
        for rule, _ in monthly:
            if rule.category_id in seen:
                overlapping.extend([seen[rule.category_id], rule.id])
            seen.setdefault(rule.category_id, rule.id)

        in_month = [e for e in entries if month.contains(e.transaction_date)]
        income = sum((e.amount for e in in_month if e.type == "income"), Decimal(0))
        expenses = sum((e.amount for e in in_month if e.type == "expense"), Decimal(0))
        total = sum((rule.amount for rule, _ in monthly), Decimal(0))
        outside = sum(
            (e.amount for e in in_month if e.type == "expense" and not any(
                e.category_id == rule.category_id and r.window.contains(e.transaction_date) for rule, r in monthly)),
            Decimal(0),
        )
        # Every monthly window lies inside the month, so the rest is covered, once each.
        budget_spent = expenses - outside
        summary = MonthSummary(
            month_window=month,
            income=income,
            expenses=expenses,
            monthly_budget_total=total,
            monthly_budget_spent=budget_spent,
            left_to_spend=total - budget_spent,
            spent_outside_budgets=outside,
            overlapping_budget_ids=tuple(dict.fromkeys(overlapping)),
        )
    return tuple(results), summary
