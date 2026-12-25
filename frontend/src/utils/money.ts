/**
 * Exact money for the browser.
 *
 * The API sends amounts as canonical decimal strings ("1300.50"). All
 * arithmetic here happens on integer paise, which JavaScript numbers hold
 * exactly up to Number.MAX_SAFE_INTEGER (about ₹90 trillion). Amounts are
 * never multiplied as floats and never rounded silently.
 */

export type Paise = number;

export const MAX_INPUT_PAISE = 99_999_999_999; // ₹99,99,99,999.99, same as the backend

const DECIMAL_TEXT = /^(-)?(\d+)(?:\.(\d{1,2}))?$/;

/** Parse API money (string, or a legacy JSON number) into integer paise. NaN when malformed. */
export function toPaise(value: string | number | null | undefined): Paise {
  if (value === null || value === undefined || value === '') return 0;
  const text = typeof value === 'number' ? String(value) : value.trim();
  const match = DECIMAL_TEXT.exec(text);
  if (!match) return Number.NaN;
  const [, sign, rupees, fraction = ''] = match;
  const paise = Number(rupees) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return Number.NaN;
  return sign && paise !== 0 ? -paise : paise;
}

/** Sum a list of API amounts exactly. */
export function sumPaise(values: Iterable<string | number | null | undefined>): Paise {
  let total = 0;
  for (const value of values) total += toPaise(value);
  return total;
}

/** Canonical API text for integer paise, e.g. 130050 -> "1300.50". */
export function paiseToCanonical(paise: Paise): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError('Amount is not an exact paise value.');
  const abs = Math.abs(paise);
  const text = `${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return paise < 0 ? `-${text}` : text;
}

/** Input-size bounds, matching the backend: checked before any pattern work. */
export const MAX_AMOUNT_RAW = 64;
export const MAX_AMOUNT_TEXT = 32;

/**
 * Validate what a person typed into an amount field.
 * Accepts digits with at most two decimals and optional Indian/international
 * comma grouping or a leading ₹. Returns canonical API text, or null.
 */
export function parseMoneyInput(raw: string): string | null {
  if (raw.length > MAX_AMOUNT_RAW) return null;
  let text = raw.trim();
  if (text.length > MAX_AMOUNT_TEXT) return null;
  if (text.startsWith('₹')) text = text.slice(1).trim();
  const grouped = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d{1,2})?$/;
  if (!grouped.test(text)) return null;
  const paise = toPaise(text.replace(/,/g, ''));
  if (!Number.isSafeInteger(paise) || paise <= 0 || paise > MAX_INPUT_PAISE) return null;
  return paiseToCanonical(paise);
}

export type Grouping = 'indian' | 'international';

/**
 * Format integer paise for display.
 * decimals: true = always two decimals, false = whole rupees (half away from
 * zero, done on integers), 'auto' = two decimals only when paise are present.
 */
export function formatPaise(
  paise: Paise,
  currency = '₹',
  { grouping = 'indian', decimals = false }: { grouping?: Grouping; decimals?: boolean | 'auto' } = {},
): string {
  if (!Number.isFinite(paise)) return `${currency}—`;
  const abs = Math.abs(paise);
  const showDecimals = decimals === 'auto' ? abs % 100 !== 0 : decimals;
  const rupees = showDecimals ? Math.trunc(abs / 100) : Math.trunc((abs + 50) / 100);
  const grouped = new Intl.NumberFormat(grouping === 'indian' ? 'en-IN' : 'en-US', { maximumFractionDigits: 0 }).format(rupees);
  const text = showDecimals ? `${grouped}.${String(abs % 100).padStart(2, '0')}` : grouped;
  const negative = paise < 0 && (showDecimals ? abs > 0 : rupees > 0);
  return `${negative ? '-' : ''}${currency}${text}`;
}

/** Short text for tight spaces such as calendar cells: 850, 17K, 1.2L or 1.2M. Never use it where the exact amount matters. */
export function compactPaise(paise: Paise, grouping: Grouping = 'indian'): string {
  const rupees = Math.round(paise / 100);
  if (rupees < 1_000) return String(rupees);
  const [size, unit] = grouping === 'indian' && rupees >= 1_00_00_000 ? [1_00_00_000, 'Cr']
    : grouping === 'indian' && rupees >= 1_00_000 ? [1_00_000, 'L']
      : rupees >= 1_000_000 ? [1_000_000, 'M'] : [1_000, 'K'];
  const value = Math.floor((rupees / size) * 10) / 10;
  return `${value >= 10 ? Math.floor(value) : value}${unit}`;
}

/** Ratio for progress bars and risk (not money). 0 when the base is not positive. */
export function ratio(part: Paise, whole: Paise): number {
  return whole > 0 && Number.isFinite(part) ? part / whole : 0;
}
