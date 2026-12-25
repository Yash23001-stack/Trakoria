// The dashboard read of backend/postgres/financial.py and backend/accounting/, in exact integer paise.
import { HttpError, type User } from './auth.ts';

type Category = { id: string; name: string | null; type: string } | null;
type Row = {
  id: string; transaction_date: string; amount: number | string; type: string;
  note?: string | null; categories?: Category; category_id?: string;
};
type BudgetRow = {
  id: string; amount: number | string; period: string; start_date: string; end_date: string | null; categories: Category;
};
type Window = { start: string; end: string }; // end is exclusive
export type Context = { month: string; today: string };
export type Storage = { url: string; anonKey: string; user: User };

const PAGE_SIZE = 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const MAX_PARALLEL_MONTHS = 12;
const OPEN_END = '9999-12-31';
const storageError = () => new HttpError(502, 'Supabase financial storage request failed.');

// --- money ---

export function toPaise(value: number | string): number {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  const paise = match ? Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0')) : NaN;
  if (!Number.isSafeInteger(paise) || paise <= 0) throw new Error('Stored amount is not exact money.');
  return paise;
}

export function moneyText(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new Error('Total is outside the exact range.');
  const digits = String(Math.abs(paise)).padStart(3, '0');
  return `${paise < 0 ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
}

// --- dates, as YYYY-MM-DD text, which sorts in calendar order ---

export function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || text < '0001') return false;
  const time = Date.parse(`${text}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text;
}

function addDays(text: string, days: number): string {
  return new Date(Date.parse(`${text}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function nextMonth(text: string): string {
  const year = Number(text.slice(0, 4));
  const month = Number(text.slice(5, 7));
  const pad = (value: number, size: number) => String(value).padStart(size, '0');
  return month === 12 ? `${pad(year + 1, 4)}-01-01` : `${pad(year, 4)}-${pad(month + 1, 2)}-01`;
}

const monthWindow = (month: string): Window => ({ start: `${month}-01`, end: nextMonth(month) });
const contains = (window: Window, day: string) => window.start <= day && day < window.end;

export function budgetWindow(context: Context, budget: Pick<BudgetRow, 'period' | 'start_date' | 'end_date'>): Window | null {
  const month = monthWindow(context.month);
  const day = contains(month, context.today) ? context.today : addDays(month.end, -1);
  let { start, end } = month;
  if (budget.period === 'weekly') {
    start = addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
    end = addDays(start, 7);
  } else if (budget.period === 'yearly') {
    start = `${day.slice(0, 4)}-01-01`;
    end = nextMonth(`${day.slice(0, 4)}-12`);
  } else if (budget.period === 'custom') {
    start = budget.start_date;
    end = OPEN_END;
  } else if (budget.period !== 'monthly') {
    throw new Error('Unsupported budget period.');
  }
  if (budget.start_date > start) start = budget.start_date;
  if (budget.end_date) {
    const after = addDays(budget.end_date, 1);
    if (after < end || budget.period === 'custom') end = after;
  }
  return start < end ? { start, end } : null;
}

// --- storage: always the signed-in user's own token, so row level security applies ---

async function readAll<T extends { id: string }>(
  storage: Storage, table: string, select: string, sortColumn: keyof T & string, filters = '',
): Promise<T[]> {
  const base = `${storage.url}/rest/v1/${table}?select=${select}${filters}&order=${sortColumn}.desc,id.desc&limit=${PAGE_SIZE}`;
  const rows: T[] = [];
  const seen = new Set<string>();
  let total: number | null = null;
  let after = '';
  for (;;) {
    let page: T[];
    try {
      const response = await fetch(base + after, {
        headers: {
          apikey: storage.anonKey, Authorization: `Bearer ${storage.user.token}`,
          ...(after ? {} : { Prefer: 'count=exact' }),
        },
        redirect: 'manual', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!after) {
        const count = /^(?:\d+-\d+|\*)\/(\d+)$/.exec((response.headers.get('Content-Range') ?? '').trim());
        total = count ? Number(count[1]) : null;
      }
      page = await response.json() as T[];
      if (!response.ok || !Array.isArray(page)) throw storageError();
    } catch {
      throw storageError();
    }
    if (page.length === 0) return rows;
    for (const row of page) {
      if (typeof row.id !== 'string' || typeof row[sortColumn] !== 'string' || seen.has(row.id)) throw storageError();
      seen.add(row.id);
      rows.push(row);
    }
    if (total !== null && rows.length >= total) return rows;
    const last = page[page.length - 1];
    const value = encodeURIComponent(String(last[sortColumn]));
    after = `&or=(${sortColumn}.lt.${value},and(${sortColumn}.eq.${value},id.lt.${encodeURIComponent(last.id)}))`;
  }
}

function readEntries(storage: Storage, window: Window, select: string): Promise<Row[]> {
  return readAll<Row>(storage, 'transactions', select, 'transaction_date',
    `&transaction_date=gte.${window.start}&transaction_date=lt.${window.end}`);
}

/** One request per calendar month, side by side; a long or open-ended range is paged instead. */
async function readOutsideMonth(storage: Storage, start: string, end: string): Promise<Row[]> {
  const columns = 'id,transaction_date,amount,type,category_id';
  const months: Window[] = [];
  for (let from = start; from < end;) {
    if (months.length === MAX_PARALLEL_MONTHS) return readEntries(storage, { start, end }, columns);
    const next = nextMonth(from);
    months.push({ start: from, end: next < end ? next : end });
    from = next;
  }
  return (await Promise.all(months.map((window) => readEntries(storage, window, columns)))).flat();
}

const categoryId = (row: { categories?: Category; category_id?: string }) => row.categories?.id || row.category_id || 'uncategorized';
const categoryName = (category?: Category) => (category?.name || 'other').toLowerCase();

export async function dashboard(storage: Storage, context: Context) {
  const month = monthWindow(context.month);
  const [shown, allBudgets] = await Promise.all([
    readEntries(storage, month, 'id,transaction_date,amount,note,type,categories(id,name,type)'),
    readAll<BudgetRow>(storage, 'budgets', 'id,amount,period,start_date,end_date,categories(id,name,type)', 'start_date'),
  ]);
  const budgets = allBudgets.filter((row) => row.categories).map((row) => ({ row, window: budgetWindow(context, row) }));
  let { start, end } = month;
  for (const { window } of budgets) {
    if (window && window.start < start) start = window.start;
    if (window && window.end > end) end = window.end;
  }
  const extra = [...await readOutsideMonth(storage, start, month.start), ...await readOutsideMonth(storage, month.end, end)];

  const entries = [...shown, ...extra].map((row) => {
    if (row.type !== 'income' && row.type !== 'expense') throw new Error('Unsupported transaction type.');
    return { category: categoryId(row), day: row.transaction_date, paise: toPaise(row.amount), type: row.type };
  });
  let income = 0;
  let expenses = 0;
  for (const entry of entries) {
    if (!contains(month, entry.day)) continue;
    if (entry.type === 'income') income += entry.paise;
    else expenses += entry.paise;
  }

  let budgetTotal = 0;
  let budgetSpent = 0;
  const firstMonthly = new Map<string, string>();
  const overlapping = new Set<string>();
  const byCategory: Record<string, string> = {};
  const budgetItems = budgets.map(({ row, window }) => {
    const category = categoryId(row);
    const amount = toPaise(row.amount);
    let spent = 0;
    if (window) {
      for (const entry of entries) {
        if (entry.type === 'expense' && entry.category === category && contains(window, entry.day)) spent += entry.paise;
      }
    }
    const name = categoryName(row.categories);
    if (window && row.period === 'monthly') {
      budgetTotal += amount;
      budgetSpent += spent;
      const first = firstMonthly.get(category);
      if (first) overlapping.add(first).add(row.id);
      else firstMonthly.set(category, row.id);
      byCategory[name] ??= moneyText(amount);
    }
    return {
      id: row.id, category: name, amount: moneyText(amount), period: row.period,
      start_date: row.start_date, end_date: row.end_date ?? null, active: window !== null,
      period_start: window?.start ?? null, period_end: window ? addDays(window.end, -1) : null,
      spent: moneyText(spent), remaining: moneyText(amount - spent),
    };
  });

  return {
    config: {
      currency: '₹',
      month: context.month,
      monthlyBudget: moneyText(budgetTotal),
      budgets: byCategory,
      budgetItems,
      summary: {
        income: moneyText(income), expenses: moneyText(expenses),
        monthly_budget_total: moneyText(budgetTotal), monthly_budget_spent: moneyText(budgetSpent),
        left_to_spend: moneyText(budgetTotal - budgetSpent), spent_outside_budgets: moneyText(expenses - budgetSpent),
        overlapping_budget_ids: [...overlapping],
      },
    },
    transactions: shown.map((row) => ({
      id: row.id, date: row.transaction_date, category: categoryName(row.categories),
      amount: moneyText(toPaise(row.amount)), note: row.note || '', type: row.type,
    })),
  };
}
