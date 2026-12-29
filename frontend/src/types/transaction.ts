export type TransactionType = 'income' | 'expense';

/**
 * Exact money as sent by the API: a canonical decimal string such as "1300.50".
 * Never do arithmetic on it directly; convert with utils/money (integer paise).
 * Legacy payloads may still carry JSON numbers, which toPaise also accepts.
 */
export type MoneyText = string;
type MoneyValue = MoneyText | number;

export interface Transaction {
  id: string;
  date: string;
  category: string;
  amount: MoneyValue;
  note: string;
  type: TransactionType | string;
}

export interface MonthSummary {
  income: MoneyText;
  expenses: MoneyText;
  monthly_budget_total: MoneyText;
  monthly_budget_spent: MoneyText;
  left_to_spend: MoneyText;
  spent_outside_budgets: MoneyText;
  overlapping_budget_ids: string[];
}

export interface AppConfig {
  currency: string;
  month?: string;
  monthlyBudget: MoneyValue;
  budgets: Record<string, MoneyValue>;
  budgetItems?: Budget[];
  summary?: MonthSummary;
}

export interface DashboardData {
  config: AppConfig;
  transactions: Transaction[];
}

/** Viewed month (YYYY-MM) and the user's local date (YYYY-MM-DD). */
export interface FinancialPeriod {
  month: string;
  today: string;
}

export interface TransactionInput {
  type: TransactionType;
  category: string;
  /** The UI sends canonical strings; a JSON number is also accepted and validated exactly by the API. */
  amount: MoneyValue;
  date: string;
  note: string;
}

export type TransactionUpdateInput = Partial<TransactionInput>;

export type BudgetPeriod = 'weekly' | 'monthly' | 'yearly' | 'custom';

export interface Budget {
  id: string;
  category: string;
  amount: MoneyValue;
  period: BudgetPeriod;
  start_date: string;
  end_date?: string | null;
  spent: MoneyValue;
  remaining: MoneyValue;
  /** The part of `spent` dated after the user's today, over the whole period. */
  spent_after_today?: MoneyValue;
  /** False when the budget's dates do not overlap the viewed period. */
  active?: boolean;
  /** Inclusive dates of the period the spend was counted over. */
  period_start?: string | null;
  period_end?: string | null;
}

export interface BudgetInput {
  category: string;
  /** The UI sends canonical strings; a JSON number is also accepted and validated exactly by the API. */
  amount: MoneyValue;
  period: BudgetPeriod;
  start_date: string;
  end_date?: string | null;
}
