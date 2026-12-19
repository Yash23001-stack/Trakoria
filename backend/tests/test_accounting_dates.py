from datetime import date, datetime

import pytest

from backend.accounting.dates import (
    DateContext,
    DateWindow,
    belongs_to_month,
    last_seven_days,
    month_window,
    parse_context,
    parse_local_date,
)


@pytest.mark.parametrize("month,start,end", [
    ("2026-04", date(2026, 4, 1), date(2026, 5, 1)),
    ("2026-10", date(2026, 10, 1), date(2026, 11, 1)),
    ("2027-02", date(2027, 2, 1), date(2027, 3, 1)),
    ("2028-02", date(2028, 2, 1), date(2028, 3, 1)),
    ("2026-12", date(2026, 12, 1), date(2027, 1, 1)),
])
def test_month_boundaries(month, start, end):
    assert month_window(month) == DateWindow(start, end)
    assert belongs_to_month(start, month)
    assert not belongs_to_month(end, month)


@pytest.mark.parametrize("value", [
    None, "", "2026-00", "2026-13", "2026-1", "26-01", "0000-01",
    "2026-01-01", " 2026-01", "2026-01\n", "9999-12", 202601,
])
def test_invalid_month_has_no_clock_fallback(value):
    with pytest.raises(ValueError):
        month_window(value)


@pytest.mark.parametrize("value", [
    None, "", "2026-02-29", "2028-02-30", "2026-04-31", "2026-00-01",
    "2026-1-01", "2026-01-1", "2026-01-01T00:00:00Z", "2026-01-01\n",
    date(2026, 1, 1), "0000-01-01",
])
def test_invalid_local_dates(value):
    with pytest.raises(ValueError):
        parse_local_date(value)


def test_explicit_context_allows_historical_and_future_months():
    assert parse_context("2020-01", "2026-10-22") == DateContext("2020-01", date(2026, 10, 22))
    assert parse_context("2030-01", "2026-10-22").selected_month == "2030-01"
    assert parse_local_date("2028-02-29") == date(2028, 2, 29)
    for month, day in [(None, "2026-01-01"), ("2026-01", None)]:
        with pytest.raises(ValueError):
            parse_context(month, day)
    with pytest.raises(TypeError):
        parse_context()


@pytest.mark.parametrize("day,month", [
    (date(2026, 4, 30), "2026-04"),
    (date(2026, 10, 31), "2026-10"),
    (date(2028, 2, 29), "2028-02"),
    (date(2027, 2, 28), "2027-02"),
])
def test_final_day_is_included(day, month):
    assert belongs_to_month(day, month)


@pytest.mark.parametrize("day,start", [
    (date(2026, 11, 3), date(2026, 10, 28)),
    (date(2027, 1, 3), date(2026, 12, 28)),
    (date(2028, 3, 2), date(2028, 2, 25)),
])
def test_last_seven_days_is_inclusive(day, start):
    assert last_seven_days(day) == (start, day)
    assert (day - start).days == 6


def test_rejects_datetime_and_unrepresentable_windows():
    with pytest.raises(ValueError):
        last_seven_days(date.min)
    with pytest.raises(ValueError):
        DateContext("2026-01", datetime(2026, 1, 1))
    with pytest.raises(ValueError):
        DateWindow(date(2026, 1, 1), date(2026, 1, 1))
    with pytest.raises(ValueError):
        belongs_to_month(datetime(2026, 1, 1), "2026-01")


# BUG-013: dates must use ASCII digits too.
@pytest.mark.parametrize("value", ["\u0968\u0966\u0968\u096c-\u0967\u0968-\u0966\u0967", "\uff12\uff10\uff12\uff16-12-01",
                                   "2026\u221212\u221201", "2026-12-01\u200b"],
                         ids=["devanagari", "fullwidth", "unicode-minus", "zero-width"])
def test_non_ascii_dates_are_rejected(value):
    with pytest.raises(ValueError):
        parse_local_date(value)
    with pytest.raises(ValueError):
        parse_context("2026-12", value)
