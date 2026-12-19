import { describe, expect, it } from 'vitest';
import { MAX_INPUT_PAISE, formatPaise, paiseToCanonical, parseMoneyInput, ratio, sumPaise, toPaise } from '../../utils/money';

describe('toPaise', () => {
  it.each([
    ['1300.50', 130050], ['0.01', 1], ['100', 10000], ['100.5', 10050], ['-35.50', -3550], ['0.00', 0],
    [100.5, 10050], [0.1, 10], [12, 1200], [null, 0], [undefined, 0], ['', 0],
  ])('parses %j exactly', (input, expected) => {
    expect(toPaise(input as string | number | null | undefined)).toBe(expected);
  });

  it.each(['abc', '1.234', '1e3', 'NaN', '1,000.00', '₹10', ' 1. '])('returns NaN for malformed %j', (input) => {
    expect(toPaise(input)).toBeNaN();
  });

  it('never accumulates float error', () => {
    expect(sumPaise(['0.10', '0.20'])).toBe(30);
    expect(paiseToCanonical(sumPaise(Array.from({ length: 1000 }, () => '0.10')))).toBe('100.00');
    // 0.1 + 0.2 !== 0.3 in floats; paise arithmetic is exact.
    expect(sumPaise([0.1, 0.2])).toBe(toPaise('0.30'));
  });
});

describe('paiseToCanonical', () => {
  it.each([[130050, '1300.50'], [1, '0.01'], [0, '0.00'], [-3550, '-35.50'], [MAX_INPUT_PAISE, '999999999.99']])('%i -> %s', (paise, text) => {
    expect(paiseToCanonical(paise)).toBe(text);
  });

  it('rejects non-integers', () => {
    expect(() => paiseToCanonical(1.5)).toThrow(RangeError);
  });
});

describe('parseMoneyInput', () => {
  it.each([
    ['1300.5', '1300.50'], ['1300', '1300.00'], [' 0.01 ', '0.01'], ['₹1,30,000.50', '130000.50'],
    ['1,300,000', '1300000.00'], ['999999999.99', '999999999.99'],
  ])('accepts %j as %j', (raw, canonical) => {
    expect(parseMoneyInput(raw)).toBe(canonical);
  });

  it.each(['', '0', '0.00', '-5', '0.001', '1000000000.00', '1e3', 'abc', '12,34', '1,,000', '.5'])('rejects %j', (raw) => {
    expect(parseMoneyInput(raw)).toBeNull();
  });
});

describe('formatPaise', () => {
  it('formats Indian and international grouping on integers', () => {
    expect(formatPaise(12345678, '₹', { decimals: true })).toBe('₹1,23,456.78');
    expect(formatPaise(12345678, '₹', { grouping: 'international', decimals: true })).toBe('₹123,456.78');
    expect(formatPaise(12345678)).toBe('₹1,23,457');
  });

  it('rounds whole rupees half away from zero and shows negatives', () => {
    expect(formatPaise(150)).toBe('₹2');
    expect(formatPaise(149)).toBe('₹1');
    expect(formatPaise(-3550, '₹', { decimals: true })).toBe('-₹35.50');
    expect(formatPaise(-49)).toBe('₹0');
  });

  it('auto shows decimals only when needed and marks malformed values', () => {
    expect(formatPaise(100000, '₹', { decimals: 'auto' })).toBe('₹1,000');
    expect(formatPaise(100050, '₹', { decimals: 'auto' })).toBe('₹1,000.50');
    expect(formatPaise(Number.NaN)).toBe('₹—');
  });
});

describe('ratio', () => {
  it('is uncapped and safe for zero', () => {
    expect(ratio(13550, 10000)).toBeCloseTo(1.355);
    expect(ratio(100, 0)).toBe(0);
  });
});

describe('parseMoneyInput size bounds (BUG-011)', () => {
  it('rejects oversized input before pattern work', () => {
    expect(parseMoneyInput('9'.repeat(33))).toBeNull();
    expect(parseMoneyInput(' '.repeat(70) + '1.00')).toBeNull();
    expect(parseMoneyInput('1'.repeat(1_000_000))).toBeNull();
  });

  it('still accepts the longest valid inputs', () => {
    expect(parseMoneyInput('₹ 99,99,99,999.99')).toBe('999999999.99');
    expect(parseMoneyInput(' '.repeat(20) + '1.00' + ' '.repeat(20))).toBe('1.00');
  });
});

describe('parseMoneyInput rejects non-ASCII digits and separators (BUG-013)', () => {
  it.each([
    ['devanagari', '\u0967\u0968.\u0969\u096a'], ['fullwidth', '\uff11\uff12.\uff13\uff14'],
    ['arabic-indic', '\u0661\u0662.\u0663\u0664'], ['nbsp thousands', '12\u00a0000.00'],
    ['unicode minus', '\u221212.00'], ['zero-width', '12\u200b.00'], ['fullwidth comma', '1\uff0c000.00'],
  ])('%s', (_label, text) => {
    expect(parseMoneyInput(text)).toBeNull();
    expect(toPaise(text)).toBeNaN();
  });
});
