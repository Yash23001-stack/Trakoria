import type { Budget, BudgetInput, DashboardData, FinancialPeriod, TransactionInput, TransactionUpdateInput } from '../types/transaction';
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

function financialError(response: Response, fallback: string): Error {
  if (response.status === 401) {
    return new Error('Supabase session is expired or invalid.');
  }

  if (response.status === 403) {
    return new Error('Financial access is not authorized for this account.');
  }

  return new Error(fallback);
}

/** Query string for the viewed month and local date; empty when no period is given. */
function periodQuery(period?: FinancialPeriod): string {
  if (!period) return '';
  return `?${new URLSearchParams({ month: period.month, today: period.today }).toString()}`;
}

export async function fetchSecureDashboardData(
  accessToken: string | null | undefined,
  period?: FinancialPeriod,
): Promise<DashboardData> {
  const response = await fetch(`${API_BASE}/api/secure/data${periodQuery(period)}`, {
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to load dashboard data');
  }

  return response.json();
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
  const response = await fetch(`${API_BASE}${path}${periodQuery(period)}`, {
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to export your data. Please try again.');
  }

  return response.blob();
}

export async function createSecureTransaction(
  accessToken: string | null | undefined,
  transaction: TransactionInput,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/secure/transactions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(accessToken),
    },
    body: JSON.stringify(transaction),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to add transaction');
  }
}

export async function deleteSecureTransaction(
  accessToken: string | null | undefined,
  transactionId: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/secure/transactions/${transactionId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to delete transaction');
  }
}

export async function updateSecureTransaction(
  accessToken: string | null | undefined,
  transactionId: string,
  transaction: TransactionUpdateInput,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/secure/transactions/${transactionId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(accessToken),
    },
    body: JSON.stringify(transaction),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to update transaction');
  }
}

export async function fetchSecureBudgets(
  accessToken: string | null | undefined,
  period?: FinancialPeriod,
): Promise<Budget[]> {
  const response = await fetch(`${API_BASE}/api/secure/budgets${periodQuery(period)}`, {
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to load budgets');
  }

  const data = await response.json();
  return data.budgets || [];
}

export async function createSecureBudget(
  accessToken: string | null | undefined,
  budget: BudgetInput,
): Promise<Budget> {
  const response = await fetch(`${API_BASE}/api/secure/budgets`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(accessToken),
    },
    body: JSON.stringify(budget),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to create budget');
  }

  return response.json();
}

export async function updateSecureBudget(
  accessToken: string | null | undefined,
  budgetId: string,
  budget: BudgetInput,
): Promise<Budget> {
  const response = await fetch(`${API_BASE}/api/secure/budgets/${budgetId}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(accessToken),
    },
    body: JSON.stringify(budget),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to update budget');
  }

  return response.json();
}

export async function deleteSecureBudget(
  accessToken: string | null | undefined,
  budgetId: string,
): Promise<void> {
  const response = await fetch(`${API_BASE}/api/secure/budgets/${budgetId}`, {
    method: 'DELETE',
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw financialError(response, 'Unable to delete budget');
  }
}

export async function downloadSecureApiFile(
  accessToken: string | null | undefined,
  endpoint: '/api/secure/export' | '/api/secure/backup',
): Promise<Blob> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    headers: authHeaders(accessToken),
  });

  if (!response.ok) {
    throw financialError(response, 'Download blocked by authorization');
  }

  return response.blob();
}

export async function fetchDashboardData(pin: string): Promise<DashboardData> {
  const response = await fetch(`${API_BASE}/api/data`, {
    headers: { 'x-pin': pin },
  });

  if (!response.ok) {
    throw new Error(response.status === 401
      ? 'Unauthorized'
      : response.status === 403
        ? 'Legacy financial access is temporarily disabled'
        : 'Unable to load dashboard data');
  }

  return response.json();
}

export async function createTransaction(pin: string, transaction: TransactionInput): Promise<void> {
  const response = await fetch(`${API_BASE}/api/transactions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-pin': pin,
    },
    body: JSON.stringify(transaction),
  });

  if (!response.ok) {
    throw new Error(response.status === 403
      ? 'Legacy financial access is temporarily disabled'
      : 'Unable to add transaction');
  }
}

export async function deleteTransaction(pin: string, transactionId: number): Promise<void> {
  const response = await fetch(`${API_BASE}/api/transactions/${transactionId}`, {
    method: 'DELETE',
    headers: { 'x-pin': pin },
  });

  if (!response.ok) {
    throw new Error(response.status === 403
      ? 'Legacy financial access is temporarily disabled'
      : 'Unable to delete transaction');
  }
}

export async function downloadApiFile(pin: string, endpoint: '/api/export' | '/api/backup'): Promise<Blob> {
  const response = await fetch(`${API_BASE}${endpoint}`, {
    headers: { 'x-pin': pin },
  });

  if (!response.ok) {
    throw new Error(response.status === 403
      ? 'Legacy financial access is temporarily disabled'
      : 'Download blocked by vault');
  }

  return response.blob();
}
