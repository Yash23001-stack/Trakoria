from dataclasses import replace
from datetime import date, timedelta
from decimal import ROUND_DOWN, Context, Decimal, localcontext

import pytest

from backend.accounting.budgets import (
    LegacyBudget,
    ResolvedMonthlyBudget,
    Transaction,
    calculate_monthly,
)
from backend.accounting.dates import parse_context

CONTEXT = parse_context("2026-10", "2026-10-22")


def txn(id, category, amount, day="2026-10-01", type="expense"):
    return Transaction(id, category, date.fromisoformat(day), Decimal(amount), type, "Same display name")


def budget(id="budget-a", category="cat-a", amount="100.00"):
    return ResolvedMonthlyBudget(id, category, Decimal(amount), date(2026, 10, 1), date(2026, 11, 1))


def calculate(transactions=(), budgets=(), **kwargs):
    return calculate_monthly(CONTEXT, transactions, budgets, transactions_complete=True, budgets_complete=True, **kwargs)


def assert_no_totals(result):
    assert result.balances == ()
    assert result.left_in_budgets is None
    assert result.budgeted_category_spending is None
    assert result.outside_monthly_budgets is None
    assert result.total_monthly_spent is None


def test_category_identity_income_and_all_month_boundaries():
    rows = [
        txn("before", "cat-a", "99.00", "2026-09-30"),
        txn("first", "cat-a", "0.10"),
        txn("last", "cat-a", "0.20", "2026-10-31"),
        txn("after", "cat-a", "99.00", "2026-11-01"),
        txn("income", "cat-a", "50.00", type="income"),
        txn("different-id-same-name", "cat-b", "20.00"),
    ]
    result = calculate(rows, [budget()])
    assert result.status == "resolved"
    assert result.balances[0].spent == Decimal("0.30")
    assert result.left_in_budgets == Decimal("99.70")
    assert result.outside_monthly_budgets == Decimal("20.00")
    assert result.total_monthly_spent == Decimal("20.30")
    assert result.balances[0].source_budget_id == "budget-a"
    assert result.balances[0].window == result.window


def test_negative_balance_and_outside_spending_equations():
    result = calculate(
        [txn("a", "cat-a", "150"), txn("b", "cat-b", "20"), txn("c", "cat-c", "30")],
        [budget(), budget("budget-b", "cat-b")],
    )
    assert result.balances[0].remaining == Decimal("-50")
    assert result.left_in_budgets == Decimal("30")
    assert result.budgeted_category_spending == Decimal("170")
    assert result.outside_monthly_budgets == Decimal("30")
    assert result.total_monthly_spent == Decimal("200")


def test_no_monthly_budget_custom_plan_and_inactive_windows():
    plan = LegacyBudget("plan", "cat-a", Decimal("100"), "custom", date(2026, 10, 1), date(2026, 10, 31))
    past = replace(budget(), start_month=date(2026, 9, 1), end_month_exclusive=date(2026, 10, 1))
    future = replace(budget("future"), start_month=date(2026, 11, 1), end_month_exclusive=None)
    result = calculate([txn("a", "cat-a", "12.50")], [plan, past, future])
    assert result.status == "no_monthly_budgets"
    assert result.left_in_budgets is None
    assert result.balances == ()
    assert result.total_monthly_spent == result.outside_monthly_budgets == Decimal("12.50")


def test_empty_complete_inputs_are_not_a_fabricated_allowance():
    result = calculate()
    assert result.status == "no_monthly_budgets"
    assert result.left_in_budgets is None
    assert result.total_monthly_spent == Decimal(0)


@pytest.mark.parametrize("period,start,end,code", [
    ("monthly", "2026-10-01", None, "ambiguous_null_end"),
    ("monthly", "2026-10-05", "2026-10-31", "ambiguous_month_boundaries"),
    ("monthly", "2026-10-01", "2026-10-30", "ambiguous_month_boundaries"),
    ("monthly", "2026-10-01", "2026-10-31", "legacy_mapping_required"),
    ("weekly", "2026-10-01", None, "unsupported_period"),
    ("yearly", "2026-10-01", None, "unsupported_period"),
    ("unknown", "2026-10-01", None, "unsupported_period"),
])
def test_legacy_never_infers_applicability(period, start, end, code):
    row = LegacyBudget("legacy", "cat-a", Decimal("100"), period, date.fromisoformat(start), date.fromisoformat(end) if end else None)
    result = calculate([txn("a", "cat-a", "10")], [budget(), row])
    assert result.status == "review_required"
    assert result.issues[0].code == code
    assert result.issues[0].source_budget_ids == ("legacy",)
    assert_no_totals(result)


def test_overlapping_resolved_candidates_never_select_newest_or_merge():
    result = calculate([txn("a", "cat-a", "10")], [budget(), budget("overlap", amount="200")])
    assert result.status == "review_required"
    assert result.issues[0].code == "overlapping_monthly_budgets"
    assert result.issues[0].source_budget_ids == ("budget-a", "overlap")
    assert_no_totals(result)


def test_finite_legacy_overlap_preserves_both_sources_without_interpretation():
    first = LegacyBudget("old-a", "cat-a", Decimal("100"), "monthly", date(2026, 10, 1), date(2026, 10, 31))
    second = replace(first, id="old-b", start_date=date(2026, 10, 15))
    result = calculate([], [first, second])
    assert result.status == "review_required"
    assert any(issue.code == "overlapping_legacy_candidates" and issue.source_budget_ids == ("old-a", "old-b") for issue in result.issues)
    assert_no_totals(result)


@pytest.mark.parametrize("month,first,last,end", [
    ("2026-04", "2026-04-01", "2026-04-30", "2026-05-01"),
    ("2027-02", "2027-02-01", "2027-02-28", "2027-03-01"),
    ("2028-02", "2028-02-01", "2028-02-29", "2028-03-01"),
    ("2026-12", "2026-12-01", "2026-12-31", "2027-01-01"),
])
def test_accounting_calendar_boundaries(month, first, last, end):
    start, final, exclusive = map(date.fromisoformat, (first, last, end))
    allocation = replace(budget(), start_month=start, end_month_exclusive=exclusive)
    rows = [
        txn("first", "cat-a", "1", first), txn("last", "cat-a", "2", last),
        txn("after", "cat-a", "50", end),
        txn("before", "cat-a", "50", (start - timedelta(days=1)).isoformat()),
    ]
    result = calculate_monthly(parse_context(month, first), rows, [allocation], transactions_complete=True, budgets_complete=True)
    assert result.total_monthly_spent == Decimal("3")
    assert result.left_in_budgets == Decimal("97")
    assert result.window.end_exclusive == exclusive


@pytest.mark.parametrize("transactions_complete,budgets_complete", [(False, True), (True, False), (False, False)])
def test_incomplete_input_never_publishes_partial_totals(transactions_complete, budgets_complete):
    result = calculate_monthly(CONTEXT, [txn("a", "cat-a", "10")], [budget()], transactions_complete=transactions_complete, budgets_complete=budgets_complete)
    assert result.status == "incomplete"
    assert_no_totals(result)


def test_missing_invalid_or_duplicate_input_fails_before_returning_totals():
    with pytest.raises(TypeError):
        calculate_monthly(CONTEXT, [], [])
    with pytest.raises(ValueError):
        calculate_monthly(CONTEXT, [], [], transactions_complete=1, budgets_complete=True)
    for rows, budgets in [([txn("a", "cat-a", "1")] * 2, []), ([], [budget()] * 2), ([{}], []), ([], [{}]), (None, []), ([], None)]:
        with pytest.raises(ValueError):
            calculate(rows, budgets)
    for changes in [{"category_id": ""}, {"amount": 1.0}, {"type": "refund"}]:
        with pytest.raises(ValueError):
            replace(txn("a", "cat-a", "1"), **changes)


def test_validated_window_and_amount_contracts():
    for changes in [{"amount": Decimal("0")}, {"start_month": date(2026, 10, 2)}, {"end_month_exclusive": date(2026, 10, 31)}]:
        with pytest.raises(ValueError):
            replace(budget(), **changes)
    with pytest.raises(ValueError):
        LegacyBudget("bad", "cat-a", Decimal("1"), "custom", date(2026, 10, 2), date(2026, 10, 1))


def test_explicit_reviewed_ongoing_window_and_decimal_context_independence():
    ongoing = replace(budget(), end_month_exclusive=None)
    with localcontext() as context:
        context.prec = 2
        result = calculate([txn("a", "cat-a", "0.10"), txn("b", "cat-a", "0.20")], [ongoing])
    assert result.left_in_budgets == Decimal("99.70")
    assert result.total_monthly_spent == Decimal("0.30")


def test_adjacent_resolved_schedules_preserve_selected_month_terms():
    october = budget()
    november = replace(budget("november", amount="200"), start_month=date(2026, 11, 1), end_month_exclusive=None)
    result = calculate([], [october, november])
    assert result.left_in_budgets == Decimal("100")
    later = calculate_monthly(parse_context("2026-11", "2026-10-22"), [], [october, november], transactions_complete=True, budgets_complete=True)
    assert later.left_in_budgets == Decimal("200")


def test_aggregate_can_exceed_individual_amount_maximum():
    result = calculate([txn("a", "cat-a", "999999999.99"), txn("b", "cat-a", "999999999.99")])
    assert result.total_monthly_spent == Decimal("1999999999.98")


@pytest.mark.parametrize("caller", [
    Context(prec=28, Emax=5, Emin=-5),  # restricted exponent range: 999999999.99 would overflow
    Context(prec=28, Emax=5, Emin=-5, traps=[]),  # silent overflow would yield Infinity
    Context(prec=3, rounding=ROUND_DOWN, traps=[]),  # silent rounding would truncate
])
def test_calculation_ignores_caller_exponent_limits_traps_and_rounding(caller):
    with localcontext(caller):
        result = calculate([txn("a", "cat-a", "999999999.99"), txn("b", "cat-a", "0.01")], [budget(amount="999999999.99")])
    assert result.total_monthly_spent == Decimal("1000000000.00")
    assert result.left_in_budgets == Decimal("-0.01")
    assert result.total_monthly_spent.is_finite()


# BUG-014: income-only month in the original calculator.
def test_income_only_month_has_zero_spending():
    result = calculate([txn("pay", "salary", "50000.00", type="income"), txn("refund", "cat-a", "20.00", type="income")],
                       [budget(amount="100.00")])
    assert result.status == "resolved"
    assert result.budgeted_category_spending == Decimal("0")
    assert result.outside_monthly_budgets == Decimal("0")
    assert result.left_in_budgets == Decimal("100.00")
    assert result.balances[0].spent == Decimal("0")


# BUG-015: inputs untouched, results frozen.
def test_calculate_monthly_does_not_modify_inputs_and_returns_frozen_results():
    import copy
    import dataclasses
    rows = [txn("t1", "cat-a", "40.00")]
    budgets = [budget()]
    before = copy.deepcopy((rows, budgets))
    result = calculate(rows, budgets)
    assert (rows, budgets) == before
    with pytest.raises(dataclasses.FrozenInstanceError):
        result.left_in_budgets = Decimal("1")
    with pytest.raises(dataclasses.FrozenInstanceError):
        result.balances[0].spent = Decimal("1")
    with pytest.raises(dataclasses.FrozenInstanceError):
        rows[0].amount = Decimal("1")
    assert isinstance(result.balances, tuple) and isinstance(result.issues, tuple)
