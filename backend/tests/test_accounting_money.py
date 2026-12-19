from decimal import Decimal, localcontext

import pytest

from backend.accounting.money import (
    MAX_AMOUNT,
    MoneyValidationError,
    format_canonical,
    parse_canonical,
    parse_human,
    requires_confirmation,
    validate_amount,
    validate_budget_limit,
)


@pytest.mark.parametrize("text", ["0.01", "100000.50", "999999999.99"])
def test_canonical_round_trip(text):
    value = parse_canonical(text)
    assert isinstance(value, Decimal)
    assert format_canonical(value) == text


@pytest.mark.parametrize("text", [
    "1000", "1000.5", "1,000.50", "₹1000.50", " ₹ 1,000.50 \t",
])
def test_human_small_amounts(text):
    expected = Decimal("1000.00") if text == "1000" else Decimal("1000.50")
    assert parse_human(text) == expected


@pytest.mark.parametrize("text", ["1,23,456.78", "123,456.78", "123456.78"])
def test_indian_and_international_grouping(text):
    assert parse_human(text) == Decimal("123456.78")


@pytest.mark.parametrize("text", ["99,99,99,999.99", "999,999,999.99"])
def test_grouped_maximum(text):
    assert parse_human(text) == MAX_AMOUNT


@pytest.mark.parametrize("text", [
    "1,00,00", "123,45,678", "1,23,456,789", "1,234,56", "1,,000",
    ",100", "100,", "01,234", "0,123", "1 000", "1,000 .50",
    "+1", "-1", "(1)", "1e2", "1E+2", "NaN", "sNaN", "Infinity",
    "-Infinity", "1.005", "1.000", "1.", ".50", "₹₹1", "1₹", "$1",
    "", " ", None, 1.5, True, Decimal("1.00"), "١٢.٣٤",
])
def test_invalid_human_input(text):
    with pytest.raises(MoneyValidationError):
        parse_human(text)


@pytest.mark.parametrize("text", [
    "1", "1.0", "01.00", " 1.00", "1.00\n", "₹1.00", "1,000.00",
    "+1.00", "-1.00", "1e2", "1.000", "NaN", None, 1.0, True,
])
def test_canonical_is_stricter_than_human_input(text):
    with pytest.raises(MoneyValidationError):
        parse_canonical(text)


@pytest.mark.parametrize("parser", [parse_canonical, parse_human])
def test_positive_amount_bounds(parser):
    assert parser("0.01") == Decimal("0.01")
    assert parser("999999999.99") == MAX_AMOUNT
    for text in ["0.00", "1000000000.00"]:
        with pytest.raises(MoneyValidationError):
            parser(text)
    assert parser("0.00", positive=False) == Decimal(0)


@pytest.mark.parametrize("value", [Decimal("0"), Decimal("-0.01"), Decimal("1000000000")])
def test_budget_limits_are_strictly_positive_and_bounded(value):
    with pytest.raises(MoneyValidationError):
        validate_budget_limit(value)


@pytest.mark.parametrize("value", [1.0, 1, True, "1.00", Decimal("NaN"), Decimal("Infinity"), Decimal("1.000")])
def test_no_float_or_inexact_decimal_validation(value):
    with pytest.raises(MoneyValidationError):
        validate_amount(value)


def test_confirmation_threshold_and_positive_transaction_contract():
    assert not requires_confirmation(Decimal("99999.99"))
    assert not requires_confirmation(Decimal("100000.00"))
    assert requires_confirmation(Decimal("100000.01"))
    with pytest.raises(MoneyValidationError):
        requires_confirmation(Decimal("0.00"))


def test_exact_arithmetic_and_aggregate_formatting():
    assert format_canonical(parse_canonical("0.10") + parse_canonical("0.20")) == "0.30"
    assert format_canonical(Decimal("-50.00")) == "-50.00"
    assert format_canonical(Decimal("-0.00")) == "0.00"
    assert format_canonical(Decimal("1999999999.98")) == "1999999999.98"
    with localcontext() as context:
        context.prec = 2
        assert format_canonical(Decimal("123456.78")) == "123456.78"
    for value in [Decimal("1.000"), Decimal("NaN"), 0.1]:
        with pytest.raises(MoneyValidationError):
            format_canonical(value)


def test_exact_context_is_fully_explicit_and_rejects_silent_changes():
    from decimal import MAX_EMAX, Inexact, Rounded, localcontext

    from backend.accounting.money import exact_context

    context = exact_context(3)
    assert context.Emax == MAX_EMAX and context.prec >= 28
    assert {Inexact, Rounded} <= {trap for trap, enabled in context.traps.items() if enabled}
    with localcontext(exact_context(0)) as ctx:
        ctx.prec = 3  # a deliberately undersized precision must raise, not round
        with pytest.raises((Inexact, Rounded)):
            Decimal("1234.56") + Decimal("0.01")
    for bad in (-1, True, 1.5, "2"):
        with pytest.raises(ValueError):
            exact_context(bad)


# BUG-011: input size is bounded before any regex or Decimal work.
@pytest.mark.parametrize("text", ["9" * 33, "1" * 30 + ".00", " " * 70 + "1.00", "9" * 5_000_000],
                         ids=["33-digits", "33-chars-decimal", "70-spaces-padding", "5M-digits"])
def test_oversized_amount_text_is_rejected_early(text):
    with pytest.raises(MoneyValidationError):
        parse_human(text)
    with pytest.raises(MoneyValidationError):
        parse_canonical(text)


@pytest.mark.parametrize("text", ["₹ 99,99,99,999.99", "  999,999,999.99  ", "999999999.99", " " * 20 + "1.00" + " " * 20],
                         ids=["indian-grouping-max", "intl-grouping-padded", "canonical-max", "40-spaces-padding"])
def test_longest_valid_inputs_still_parse(text):
    assert parse_human(text) > 0


def test_huge_input_is_rejected_quickly():
    import time
    started = time.perf_counter()
    for _ in range(100):
        with pytest.raises(MoneyValidationError):
            parse_human("9" * 1_000_000)
    assert time.perf_counter() - started < 0.5


# BUG-013: only ASCII digits are money. Python's [0-9] is ASCII-only, but str.isdigit()
# and Decimal() accept other scripts, so pin the behaviour with explicit cases.
UNICODE_LOOKALIKES = {
    "devanagari-digits": "\u0967\u0968.\u0969\u096a",
    "bengali-digits": "\u09e7\u09e8.\u09e9\u09ea",
    "arabic-indic-digits": "\u0661\u0662.\u0663\u0664",
    "fullwidth-digits": "\uff11\uff12.\uff13\uff14",
    "superscript-digits": "\u00b9\u00b2.00",
    "mixed-script": "1\u0968.00",
    "nbsp-thousands": "12\u00a0000.00",
    "narrow-nbsp-thousands": "12\u202f000.00",
    "unicode-minus": "\u221212.00",
    "zero-width-space": "12\u200b.00",
    "fullwidth-comma": "1\uff0c000.00",
    "fullwidth-rupee-like": "\uffe612.00",
}


@pytest.mark.parametrize("text", list(UNICODE_LOOKALIKES.values()), ids=list(UNICODE_LOOKALIKES))
def test_non_ascii_digits_and_separators_are_rejected(text):
    with pytest.raises(MoneyValidationError):
        parse_human(text)
    with pytest.raises(MoneyValidationError):
        parse_canonical(text)


def test_unicode_whitespace_after_rupee_is_treated_as_whitespace():
    # Documented behaviour: str.strip()/lstrip() treat NBSP as whitespace, so this
    # harmless form is accepted; the digits themselves must still be ASCII.
    assert parse_human("\u20b9\u00a012.00") == Decimal("12.00")
