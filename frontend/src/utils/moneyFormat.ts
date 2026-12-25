import { createContext, useContext } from 'react';
import { formatPaise, type Grouping, type Paise } from './money';

/** How amounts are shown. Display only: stored amounts are never converted. */
export type MoneyFormat = { currency: string; grouping: Grouping; decimals: boolean };

export const DEFAULT_MONEY_FORMAT: MoneyFormat = { currency: '₹', grouping: 'indian', decimals: false };
export const CURRENCIES = [
  { value: '₹', label: '₹ Indian rupee' },
  { value: '$', label: '$ US dollar' },
  { value: '€', label: '€ Euro' },
  { value: '£', label: '£ British pound' },
  { value: 'AED ', label: 'AED UAE dirham' },
] as const;

const STORAGE_KEY = 'trakoria_display';

/** A display preference for this device. It holds no account or financial data. */
export function loadMoneyFormat(): MoneyFormat {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (typeof saved !== 'object' || saved === null) return DEFAULT_MONEY_FORMAT;
    const { currency, grouping, decimals } = saved as Record<string, unknown>;
    return {
      currency: CURRENCIES.find((option) => option.value === currency)?.value ?? DEFAULT_MONEY_FORMAT.currency,
      grouping: grouping === 'international' ? 'international' : 'indian',
      decimals: decimals === true,
    };
  } catch {
    return DEFAULT_MONEY_FORMAT; // storage denied or unreadable: the defaults always work
  }
}

export function saveMoneyFormat(format: MoneyFormat): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(format));
  } catch {
    // Storage denied: the choice still applies until the page is closed.
  }
}

export const MoneyFormatContext = createContext<MoneyFormat>(DEFAULT_MONEY_FORMAT);

export type FormatMoney = (amount: Paise, options?: { decimals?: boolean | 'auto' }) => string;

/** Formats paise with the user's display settings. `decimals` overrides one use: always, or only when present. */
export function useMoney(): FormatMoney {
  const { currency, grouping, decimals } = useContext(MoneyFormatContext);
  return (amount, options) => formatPaise(amount, currency, { grouping, decimals: decimals || (options?.decimals ?? false) });
}
