from datetime import date
from decimal import Context, Decimal, localcontext

import pytest

from backend.accounting import budget_periods as bp
from backend.accounting.budget_periods import BudgetRule, Entry, budget_window, evaluate, reference_day
from backend.accounting.dates import parse_context

# Viewing December 2026 on Saturday 19 Dec 2026 (week Mon 14 - Sun 20).
DEC = parse_context("2026-12", "2026-12-19")


def rule(period="monthly", start="2026-01-01", end=None, amount="1000.00", id="b1", category="food"):
    return BudgetRule(id, category, Decimal(amount), period, date.fromisoformat(start),
                      date.fromisoformat(end) if end else None)


def exp(day, amount="10.00", category="food", type="expense"):
    return Entry(category, date.fromisoformat(day), Decimal(amount), type)


def window(context, r):
    w = budget_window(context, r)
    return None if w is None else (w.start.isoformat(), w.end_exclusive.isoformat())


def test_reference_day_is_local_date_in_viewed_month_else_month_end():
    assert reference_day(DEC) == date(2026, 12, 19)
    assert reference_day(parse_context("2026-10", "2026-12-19")) == date(2026, 10, 31)
    assert reference_day(parse_context("2027-02", "2026-12-19")) == date(2027, 2, 28)


@pytest.mark.parametrize("period,expected", [
    ("monthly", ("2026-12-01", "2027-01-01")),
    ("weekly", ("2026-12-14", "2026-12-21")),  # Monday-Sunday containing the 19th
    ("yearly", ("2026-01-01", "2027-01-01")),
])
def test_calendar_aligned_periods(period, expected):
    assert window(DEC, rule(period)) == expected


def test_custom_uses_whole_inclusive_window_and_open_end():
    assert window(DEC, rule("custom", "2026-11-20", "2026-12-05")) == ("2026-11-20", "2026-12-06")
    assert window(DEC, rule("custom", "2026-11-20")) == ("2026-11-20", "9999-12-31")


def test_periods_are_clipped_to_budget_dates_and_inactive_when_empty():
    assert window(DEC, rule("monthly", start="2026-12-15")) == ("2026-12-15", "2027-01-01")
    assert window(DEC, rule("monthly", start="2026-06-01", end="2026-12-10")) == ("2026-12-01", "2026-12-11")
    assert window(DEC, rule("monthly", start="2027-01-01")) is None  # starts after the month
    assert window(DEC, rule("monthly", start="2026-01-01", end="2026-11-30")) is None  # ended before
    assert window(DEC, rule("weekly", start="2026-12-21")) is None


def test_past_month_weekly_uses_week_of_month_end():
    october = parse_context("2026-10", "2026-12-19")  # 31 Oct 2026 is a Saturday
    assert window(october, rule("weekly")) == ("2026-10-26", "2026-11-02")


def test_spend_counts_only_expenses_of_the_category_inside_the_window():
    entries = [
        exp("2026-11-30", "500.00"),  # previous month: excluded (old bug counted all-time)
        exp("2026-12-01", "100.10"),
        exp("2026-12-31", "0.01"),
        exp("2027-01-01", "999.00"),  # next month: excluded
        exp("2026-12-10", "50.00", category="travel"),
        exp("2026-12-10", "40000.00", category="food", type="income"),
    ]
    (result,), _ = evaluate(DEC, [rule()], entries)
    assert result.active and result.spent == Decimal("100.11")
    assert result.remaining == Decimal("899.89")


def test_over_budget_remaining_is_negative_not_capped():
    (result,), summary = evaluate(DEC, [rule(amount="100.00")], [exp("2026-12-02", "135.50")])
    assert result.remaining == Decimal("-35.50")
    assert summary.left_to_spend == Decimal("-35.50")


def test_inactive_budget_counts_nothing():
    (result,), summary = evaluate(DEC, [rule(start="2027-01-01")], [exp("2026-12-02")])
    assert not result.active and result.window is None and result.spent == Decimal("0")
    assert summary.monthly_budget_total == Decimal("0")


def test_month_summary_uses_active_monthly_budgets_only():
    budgets = [
        rule(id="food", category="food", amount="1000.00"),
        rule(id="late", category="rent", amount="2000.00", start="2026-12-15"),
        rule("weekly", id="wk", category="drink", amount="300.00"),
        rule("yearly", id="yr", category="travel", amount="9000.00"),
    ]
    entries = [
        exp("2026-12-03", "200.00", "food"),
        exp("2026-12-05", "700.00", "rent"),   # before the rent budget starts: outside budgets
        exp("2026-12-16", "1500.00", "rent"),
        exp("2026-12-16", "120.00", "drink"),  # weekly budget: not in the monthly summary
        exp("2026-12-18", "60.00", "misc"),
        exp("2026-12-01", "50000.00", "salary", "income"),
        exp("2026-11-30", "999.00", "food"),   # other month
    ]
    results, summary = evaluate(DEC, budgets, entries)
    by_id = {r.budget_id: r for r in results}
    assert by_id["late"].spent == Decimal("1500.00")
    assert by_id["wk"].spent == Decimal("120.00")
    assert summary.income == Decimal("50000.00")
    assert summary.expenses == Decimal("2580.00")
    assert summary.monthly_budget_total == Decimal("3000.00")
    assert summary.monthly_budget_spent == Decimal("1700.00")
    assert summary.left_to_spend == Decimal("1300.00")
    assert summary.spent_outside_budgets == Decimal("880.00")
    assert summary.overlapping_budget_ids == ()


def test_overlapping_monthly_budgets_are_flagged():
    _, summary = evaluate(DEC, [rule(id="a"), rule(id="b", start="2026-06-01")], [])
    assert summary.overlapping_budget_ids == ("a", "b")


def test_overlapping_budgets_do_not_hide_spending_outside_budgets():
    # BUG-051: food is counted by both budgets, but the travel expense is still outside them.
    budgets = [rule(id="a"), rule(id="b", start="2026-12-10")]
    entries = [exp("2026-12-12", "800.00"), exp("2026-12-05", "100.00"), exp("2026-12-06", "500.00", "travel")]
    _, summary = evaluate(DEC, budgets, entries)
    assert summary.expenses == Decimal("1400.00")
    assert summary.monthly_budget_spent == Decimal("900.00")
    assert summary.spent_outside_budgets == Decimal("500.00")


# BUG-054 (QA-01): budgets that share a category add up their limits, but count each expense once.
@pytest.mark.parametrize("budgets, entries, total, inside, outside, per_budget", [
    # The QA case: food 1,000 + 500, food 800 spent, travel 500 outside.
    ([("a", "1000.00", "2026-01-01", None), ("b", "500.00", "2026-06-01", None)],
     [("2026-12-02", "800.00", "food"), ("2026-12-03", "500.00", "travel")],
     "1500.00", "800.00", "500.00", ["800.00", "800.00"]),
    # Partly overlapping dates, several expenses: one in the first only, two in both, one in the second only.
    ([("a", "1000.00", "2026-12-01", "2026-12-20"), ("b", "500.00", "2026-12-10", "2026-12-31")],
     [("2026-12-05", "100.10", "food"), ("2026-12-10", "200.20", "food"), ("2026-12-20", "50.00", "food"), ("2026-12-25", "30.03", "food")],
     "1500.00", "380.33", "0", ["350.30", "280.23"]),
    # Separate dates in one month, with an expense between them that no budget covers.
    ([("a", "100.00", "2026-12-01", "2026-12-05"), ("b", "100.00", "2026-12-20", "2026-12-31")],
     [("2026-12-05", "10.00", "food"), ("2026-12-10", "20.00", "food"), ("2026-12-20", "40.00", "food")],
     "200.00", "50.00", "20.00", ["10.00", "40.00"]),
    # Really overspent: over both limits together by exactly 100.
    ([("a", "1000.00", "2026-01-01", None), ("b", "500.00", "2026-06-01", None)],
     [("2026-12-02", "900.00", "food"), ("2026-12-03", "700.00", "food")],
     "1500.00", "1600.00", "0", ["1600.00", "1600.00"]),
    # Three budgets for one category.
    ([("a", "100.00", "2026-01-01", None), ("b", "100.00", "2026-02-01", None), ("c", "100.00", "2026-12-15", None)],
     [("2026-12-16", "90.00", "food")],
     "300.00", "90.00", "0", ["90.00", "90.00", "90.00"]),
])
def test_an_expense_is_counted_once_when_monthly_budgets_overlap(budgets, entries, total, inside, outside, per_budget):
    results, summary = evaluate(
        DEC, [rule(id=i, amount=amount, start=start, end=end) for i, amount, start, end in budgets],
        [exp(day, amount, category) for day, amount, category in entries],
    )
    assert summary.monthly_budget_total == Decimal(total)
    assert summary.monthly_budget_spent == Decimal(inside)
    assert summary.left_to_spend == Decimal(total) - Decimal(inside)
    assert summary.spent_outside_budgets == Decimal(outside)
    assert summary.monthly_budget_spent + summary.spent_outside_budgets == summary.expenses
    assert [r.spent for r in results] == [Decimal(value) for value in per_budget]


# BUG-055 (QA-02): only the server sees the whole period, so it says how much is dated after today.
@pytest.mark.parametrize("kwargs, spent, later", [
    ({"period": "weekly"}, "12200.00", "12000.00"),
    ({"period": "yearly"}, "1300.00", "0"),
    ({"period": "custom", "start": "2026-12-20", "end": "2027-02-28"}, "17200.00", "17000.00"),
    ({"period": "monthly"}, "1200.00", "0"),
])
def test_spending_dated_after_today_is_reported_for_the_whole_period(kwargs, spent, later):
    context = parse_context("2026-12", "2026-12-29")
    entries = [exp("2026-03-01", "100.00"), exp("2026-12-10", "1000.00"), exp("2026-12-29", "200.00"),
               exp("2027-01-02", "12000.00"), exp("2027-02-10", "5000.00"), exp("2027-01-02", "7.00", "travel")]
    (result,), _ = evaluate(context, [rule(**kwargs)], entries)
    assert (result.spent, result.spent_after_today) == (Decimal(spent), Decimal(later))


def test_spending_after_today_covers_future_and_finished_periods():
    entries = [exp("2026-11-10", "10.00"), exp("2027-01-05", "20.00")]
    (future,), _ = evaluate(parse_context("2027-01", "2026-12-29"), [rule()], entries)
    assert (future.spent, future.spent_after_today) == (Decimal("20.00"), Decimal("20.00"))
    (past,), _ = evaluate(parse_context("2026-11", "2026-12-29"), [rule()], entries)
    assert (past.spent, past.spent_after_today) == (Decimal("10.00"), Decimal("0"))


def test_results_ignore_caller_decimal_context():
    with localcontext(Context(prec=28, Emax=5, Emin=-5, traps=[])):
        (result,), summary = evaluate(DEC, [rule(amount="999999999.99")],
                                      [exp("2026-12-02", "999999999.99"), exp("2026-12-03", "0.01")])
    assert result.spent == Decimal("1000000000.00")
    assert summary.left_to_spend == Decimal("-0.01")


@pytest.mark.parametrize("kwargs", [
    {"amount": "0.00"}, {"amount": "0.001"}, {"amount": "-5.00"},
    {"period": "daily"}, {"start": "2026-12-10", "end": "2026-12-09"},
])
def test_invalid_budget_rules_are_rejected(kwargs):
    with pytest.raises(ValueError):
        rule(**kwargs)


def test_invalid_inputs_are_rejected():
    with pytest.raises(ValueError):
        exp("2026-12-01", "-1.00")
    with pytest.raises(ValueError):
        evaluate(DEC, [rule(id="x"), rule(id="x")], [])
    with pytest.raises(ValueError):
        evaluate("2026-12", [], [])


def test_stored_amounts_above_the_input_maximum_still_read():
    (result,), _ = evaluate(DEC, [rule(amount="5000000000.00")], [exp("2026-12-02", "1234567890.12")])
    assert result.remaining == Decimal("3765432109.88")


# BUG-012: identifiers are compared exactly, so padded or oversized ids are refused.
@pytest.mark.parametrize("bad", ["", "   ", "food ", " food", "\tfood", "food\n", "x" * 129, None, 7])
def test_padded_blank_or_oversized_identifiers_are_rejected(bad):
    with pytest.raises((ValueError, TypeError)):
        bp.BudgetRule("b1", bad, Decimal("10.00"), "monthly", date(2026, 1, 1), None)
    with pytest.raises((ValueError, TypeError)):
        bp.BudgetRule(bad, "food", Decimal("10.00"), "monthly", date(2026, 1, 1), None)
    with pytest.raises((ValueError, TypeError)):
        bp.Entry(bad, date(2026, 12, 1), Decimal("1.00"), "expense")


@pytest.mark.parametrize("good", ["food", "uncategorized", "3f1c9a52-0b6e-4c8e-9d7a-2f5b8e1a6c43", "x" * 128])
def test_normal_identifiers_are_accepted(good):
    assert bp.BudgetRule("b1", good, Decimal("10.00"), "monthly", date(2026, 1, 1), None).category_id == good
    assert bp.Entry(good, date(2026, 12, 1), Decimal("1.00"), "expense").category_id == good


# BUG-014: a month with income but no expenses.
def test_income_only_month_counts_no_spending():
    ctx = parse_context("2026-12", "2026-12-19")
    rules = [BudgetRule("b-food", "food", Decimal("1000.00"), "monthly", date(2026, 1, 1), None),
             BudgetRule("b-trip", "travel", Decimal("500.00"), "weekly", date(2026, 1, 1), None)]
    entries = [Entry("salary", date(2026, 12, 1), Decimal("50000.00"), "income"),
               Entry("food", date(2026, 12, 5), Decimal("200.00"), "income")]  # a refund booked as income
    items, summary = evaluate(ctx, rules, entries)
    assert summary.income == Decimal("50200.00")
    assert summary.expenses == Decimal("0")
    assert summary.monthly_budget_spent == Decimal("0")
    assert summary.spent_outside_budgets == Decimal("0")
    assert summary.left_to_spend == Decimal("1000.00")
    assert [item.spent for item in items] == [Decimal("0"), Decimal("0")]
    assert [item.remaining for item in items] == [Decimal("1000.00"), Decimal("500.00")]


# BUG-015: inputs and results are immutable and inputs are never modified.
def test_rules_entries_and_results_are_immutable_and_inputs_untouched():
    import copy
    import dataclasses
    ctx = parse_context("2026-12", "2026-12-19")
    rules = [BudgetRule("b-food", "food", Decimal("1000.00"), "monthly", date(2026, 1, 1), None)]
    entries = [Entry("food", date(2026, 12, 3), Decimal("120.50"), "expense")]
    before = copy.deepcopy((rules, entries))
    items, summary = evaluate(ctx, rules, entries)
    evaluate(ctx, rules, entries)
    assert (rules, entries) == before
    for frozen, field, value in ((rules[0], "amount", Decimal("1")), (entries[0], "amount", Decimal("1")),
                                 (items[0], "spent", Decimal("1")), (summary, "expenses", Decimal("1"))):
        with pytest.raises(dataclasses.FrozenInstanceError):
            setattr(frozen, field, value)
    assert isinstance(items, tuple)
    assert isinstance(summary.overlapping_budget_ids, tuple)
