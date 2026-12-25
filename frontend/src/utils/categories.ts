import { createContext, useContext } from 'react';
import type { TransactionType } from '../types/transaction';

export type Category = {
  id: string;
  /** Lower case, as transactions and budgets name it. */
  name: string;
  type: TransactionType;
  is_default: boolean;
  /** Not offered for new entries. Existing entries keep it. */
  hidden: boolean;
};

export const MAX_CATEGORY_NAME = 30;

/** The defaults every account has in the database (migration 002), as the API names them. */
const DEFAULT_CATEGORIES: Record<TransactionType, readonly string[]> = {
  expense: ['food', 'drink', 'petrol', 'travel', 'shopping', 'bills', 'rent', 'entertainment', 'health', 'other'],
  income: ['salary', 'bonus', 'extra income', 'other'],
};

const typeOf = (type: string): TransactionType => (type.toLowerCase() === 'income' ? 'income' : 'expense');

/** Familiar order: defaults, then the user's own by name, then "other". */
export function sortCategories<T extends { name: string }>(items: readonly T[], type: TransactionType): T[] {
  const rank = ({ name }: T) => {
    if (name === 'other') return 1_000;
    const index = DEFAULT_CATEGORIES[type].indexOf(name);
    return index === -1 ? 500 : index;
  };
  return [...items].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/**
 * Names to offer for one type; the API refuses a category of the other type. Without a
 * loaded list the defaults are used. `keep` stays offered even when hidden, for editing.
 */
export function categoryNames(categories: readonly Category[] | null, type: string, keep?: string): string[] {
  const kind = typeOf(type);
  if (categories === null) {
    const defaults = [...DEFAULT_CATEGORIES[kind]];
    return keep && !defaults.includes(keep) ? [...defaults, keep] : defaults;
  }
  const offered = categories.filter((item) => item.type === kind && (!item.hidden || item.name === keep));
  const names = sortCategories(offered, kind).map((item) => item.name);
  return keep && !names.includes(keep) ? [...names, keep] : names;
}

export type CategoryStore = {
  /** null while loading, or when the list could not be loaded. */
  categories: Category[] | null;
  status: 'loading' | 'ready' | 'unavailable';
  /** False until the database allows changes. */
  editable: boolean;
  /** Makes a category available and returns the name to use. */
  add: (name: string, type: TransactionType) => Promise<string>;
  rename: (id: string, name: string) => Promise<void>;
  setHidden: (id: string, hidden: boolean) => Promise<void>;
  reload: () => void;
};

const unavailable = () => Promise.reject(new Error('Changing categories is not available yet.'));

export const DEFAULT_CATEGORY_STORE: CategoryStore = {
  categories: null, status: 'unavailable', editable: false,
  add: unavailable, rename: unavailable, setHidden: unavailable, reload: () => undefined,
};

export const CategoriesContext = createContext<CategoryStore>(DEFAULT_CATEGORY_STORE);
export const useCategoryStore = () => useContext(CategoriesContext);
