"""Explicit calendar context. Helpers never read the system clock."""

import re
from dataclasses import dataclass
from datetime import date, timedelta


def require_date(value: date) -> date:
    """Require a date-only value, rejecting datetime and string coercions."""
    if type(value) is not date:
        raise ValueError("Expected a date-only value.")
    return value


def parse_local_date(value: str) -> date:
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value):
        raise ValueError("local_date must be YYYY-MM-DD.")
    return date.fromisoformat(value)


@dataclass(frozen=True)
class DateWindow:
    """Inclusive start and exclusive end."""

    start: date
    end_exclusive: date

    def __post_init__(self) -> None:
        require_date(self.start)
        require_date(self.end_exclusive)
        if self.end_exclusive <= self.start:
            raise ValueError("Window end must follow its start.")

    def contains(self, value: date) -> bool:
        return self.start <= require_date(value) < self.end_exclusive


def month_window(selected_month: str) -> DateWindow:
    """Parse YYYY-MM and return its complete calendar window.

    December 9999 is rejected because its exclusive end is unrepresentable.
    """
    if not isinstance(selected_month, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}", selected_month):
        raise ValueError("selected_month must be YYYY-MM.")
    year, month = map(int, selected_month.split("-"))
    start = date(year, month, 1)
    end = date(year + 1, 1, 1) if month == 12 else date(year, month + 1, 1)
    return DateWindow(start, end)


@dataclass(frozen=True)
class DateContext:
    selected_month: str
    local_date: date

    def __post_init__(self) -> None:
        month_window(self.selected_month)
        require_date(self.local_date)


def parse_context(selected_month: str, local_date: str) -> DateContext:
    """Require both explicit wire values; historical/future selections are valid."""
    return DateContext(selected_month, parse_local_date(local_date))


def last_seven_days(local_date: date) -> tuple[date, date]:
    """Return inclusive endpoints [local_date - 6 days, local_date]."""
    require_date(local_date)
    try:
        return local_date - timedelta(days=6), local_date
    except OverflowError as exc:
        raise ValueError("Seven-day window is outside the supported calendar.") from exc


def belongs_to_month(value: date, selected_month: str) -> bool:
    return month_window(selected_month).contains(value)
