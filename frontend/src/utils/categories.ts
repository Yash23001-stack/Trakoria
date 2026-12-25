import type { TransactionType } from '../types/transaction';

/** The defaults every account has in the database (migration 002), as the API names them. */
const DEFAULT_CATEGORIES: Record<TransactionType, readonly string[]> = {
  expense: ['food', 'drink', 'petrol', 'travel', 'shopping', 'bills', 'rent', 'entertainment', 'health', 'other'],
  income: ['salary', 'bonus', 'extra income', 'other'],
};

export const EXPENSE_CATEGORIES = DEFAULT_CATEGORIES.expense;

/** Categories valid for one type. The API refuses a category of the other type. */
export function categoriesFor(type: string): readonly string[] {
  return type.toLowerCase() === 'income' ? DEFAULT_CATEGORIES.income : DEFAULT_CATEGORIES.expense;
}
