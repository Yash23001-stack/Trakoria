import type { Budget, BudgetInput, DashboardData, FinancialPeriod, TransactionInput, TransactionUpdateInput } from '../types/transaction';
import type { Category } from '../utils/categories';
import { requestApi, type RequestMessages } from './http';
import { requestIdentity, type BackendIdentity, type IdentityRequestOptions } from './identity';
export type { BackendIdentity } from './identity';

const PLACEHOLDER_API_URLS = new Set([
  '',
  'https://your-render-service.onrender.com',
  'https://your-backend.example.com',
]);

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}

export function resolveApiBaseUrl(
  configuredUrl: string | undefined = import.meta.env.VITE_API_BASE_URL,
  hostname: string = window.location.hostname,
): string {
  const normalized = configuredUrl?.trim().replace(/\/+$/, '') ?? '';

  if (normalized && !PLACEHOLDER_API_URLS.has(normalized)) {
    return normalized;
  }

  if (isLocalHost(hostname)) {
    return `http://${hostname}:8000`;
  }

  throw new Error('Missing VITE_API_BASE_URL for hosted Trakoria frontend.');
}

export const API_BASE = resolveApiBaseUrl();

export async function fetchAuthenticatedIdentity(
  accessToken: string | null | undefined, options?: IdentityRequestOptions,
): Promise<BackendIdentity> {
  const token = accessToken?.trim();

  if (!token) {
    throw new Error('Supabase session is required to contact the backend.');
  }

  return requestIdentity(`${API_BASE}/api/auth/me`, token, options);
}

function requireAccessToken(accessToken: string | null | undefined): string {
  const token = accessToken?.trim();

  if (!token) {
    throw new Error('Supabase session is required to contact the backend.');
  }

  return token;
}

function authHeaders(accessToken: string | null | undefined): { Authorization: string } {
  return {
    Authorization: `Bearer ${requireAccessToken(accessToken)}`,
  };
}

/** Query string for the viewed month and local date; empty when no period is given. */
function periodQuery(period?: FinancialPeriod): string {
  if (!period) return '';
  return `?${new URLSearchParams({ month: period.month, today: period.today }).toString()}`;
}

function secureRequest<T>(
  accessToken: string | null | undefined, path: string, messages: RequestMessages,
  read: (response: Response) => Promise<T> | T, method = 'GET', body?: unknown,
): Promise<T> {
  // Resolved first: a missing session is a caller error, not a failed request.
  const authorization = authHeaders(accessToken);
  return requestApi(`${API_BASE}${path}`, {
    ...(method === 'GET' ? {} : { method }),
    headers: body === undefined ? authorization : { 'Content-Type': 'application/json', ...authorization },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }, messages, read);
}

const json = <T>(response: Response) => response.json() as Promise<T>;
const nothing = () => undefined;

/** A success status already confirms the save; an API without this detail counts as created. */
const wasCreated = (response: Response): Promise<boolean> => Promise.resolve()
  .then(() => json<{ created?: boolean }>(response))
  .then((body) => body?.created !== false, () => true);

export const UNCONFIRMED_CHANGE = "We couldn't confirm this change. Check the refreshed list before trying again.";

export async function fetchSecureDashboardData(
  accessToken: string | null | undefined,
  period?: FinancialPeriod,
): Promise<DashboardData> {
  return secureRequest(accessToken, `/api/secure/data${periodQuery(period)}`, {
    failed: 'Unable to load dashboard data', unavailable: "We couldn't reach the server.",
  }, json<DashboardData>);
}

export async function fetchSecureCategories(
  accessToken: string | null | undefined,
): Promise<{ categories: Category[]; editable: boolean }> {
  return secureRequest(accessToken, '/api/secure/categories', { failed: 'Unable to load categories' }, json<{ categories: Category[]; editable: boolean }>);
}

const readCategory = async (response: Response) => (await json<{ category: Category }>(response)).category;

/** Safe to repeat: a name the user already has is returned, not added twice. */
export async function createSecureCategory(
  accessToken: string | null | undefined, name: string, type: Category['type'],
): Promise<Category> {
  return secureRequest(accessToken, '/api/secure/categories', {
    failed: 'This name cannot be used. Try 1 to 30 letters or numbers.',
    unavailable: "We couldn't confirm this was added. Try again: it won't be added twice.",
    conflict: 'You already have 50 categories of your own, which is the most allowed.',
  }, readCategory, 'POST', { name, type });
}

export async function updateSecureCategory(
  accessToken: string | null | undefined, id: string, changes: { name?: string; hidden?: boolean },
): Promise<Category> {
  return secureRequest(accessToken, `/api/secure/categories/${id}`, {
    failed: 'This change was not accepted. Names need 1 to 30 letters or numbers.',
    unavailable: "We couldn't confirm this change. Try again.",
    conflict: 'You already have a category with this name.',
  }, readCategory, 'PATCH', changes);
}

export type ExportKind = 'csv' | 'json';

/**
 * Full account export from the server: every transaction, not only the
 * viewed month (BUG-009). CSV from /api/secure/export, JSON from /api/secure/backup.
 */
export async function downloadSecureExport(
  accessToken: string | null | undefined,
  kind: ExportKind,
  period?: FinancialPeriod,
): Promise<Blob> {
  const path = kind === 'csv' ? '/api/secure/export' : '/api/secure/backup';
  return secureRequest(accessToken, `${path}${periodQuery(period)}`, {
    failed: 'Unable to export your data. Please try again.',
  }, (response) => response.blob());
}

/**
 * `id` identifies this entry: sending the same id again can never add it twice.
 * Resolves to false when the entry was already stored, so nothing new was added.
 */
export async function createSecureTransaction(
  accessToken: string | null | undefined,
  transaction: TransactionInput & { id?: string },
): Promise<boolean> {
  return secureRequest(accessToken, '/api/secure/transactions', {
    failed: 'Unable to add transaction',
    unavailable: "We couldn't confirm this was saved. Save again to finish: it won't be added twice.",
    conflict: 'Your earlier entry was already saved. To add this as a separate entry, save again.',
  }, wasCreated, 'POST', transaction);
}

export async function deleteSecureTransaction(
  accessToken: string | null | undefined,
  transactionId: string,
): Promise<void> {
  return secureRequest(accessToken, `/api/secure/transactions/${transactionId}`, {
    failed: 'Unable to delete transaction', unavailable: UNCONFIRMED_CHANGE,
    notFound: 'This transaction no longer exists. It may already have been deleted.',
  }, nothing, 'DELETE');
}

export async function updateSecureTransaction(
  accessToken: string | null | undefined,
  transactionId: string,
  transaction: TransactionUpdateInput,
): Promise<void> {
  return secureRequest(accessToken, `/api/secure/transactions/${transactionId}`, {
    failed: 'Unable to update transaction', unavailable: UNCONFIRMED_CHANGE,
  }, nothing, 'PATCH', transaction);
}

export async function fetchSecureBudgets(
  accessToken: string | null | undefined,
  period?: FinancialPeriod,
): Promise<Budget[]> {
  return secureRequest(accessToken, `/api/secure/budgets${periodQuery(period)}`, {
    failed: 'Unable to load budgets',
  }, async (response) => (await json<{ budgets?: Budget[] }>(response)).budgets || []);
}

const DUPLICATE_BUDGET = 'A budget for this category, period and start date already exists.';

export async function createSecureBudget(
  accessToken: string | null | undefined,
  budget: BudgetInput,
): Promise<Budget> {
  return secureRequest(accessToken, '/api/secure/budgets', {
    failed: 'Unable to create budget', unavailable: UNCONFIRMED_CHANGE, conflict: DUPLICATE_BUDGET,
  }, json<Budget>, 'POST', budget);
}

export async function updateSecureBudget(
  accessToken: string | null | undefined,
  budgetId: string,
  budget: BudgetInput,
): Promise<Budget> {
  return secureRequest(accessToken, `/api/secure/budgets/${budgetId}`, {
    failed: 'Unable to update budget', unavailable: UNCONFIRMED_CHANGE, conflict: DUPLICATE_BUDGET,
  }, json<Budget>, 'PATCH', budget);
}

export async function deleteSecureBudget(
  accessToken: string | null | undefined,
  budgetId: string,
): Promise<void> {
  return secureRequest(accessToken, `/api/secure/budgets/${budgetId}`, {
    failed: 'Unable to delete budget', unavailable: UNCONFIRMED_CHANGE,
    notFound: 'This budget no longer exists. It may already have been deleted.',
  }, nothing, 'DELETE');
}

export async function downloadSecureApiFile(
  accessToken: string | null | undefined,
  endpoint: '/api/secure/export' | '/api/secure/backup',
): Promise<Blob> {
  return secureRequest(accessToken, endpoint, {
    failed: 'Download blocked by authorization',
  }, (response) => response.blob());
}
