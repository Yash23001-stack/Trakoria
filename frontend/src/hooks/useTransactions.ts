import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createSecureBudget,
  createSecureTransaction,
  deleteSecureBudget,
  deleteSecureTransaction,
  fetchSecureDashboardData,
  updateSecureTransaction,
  updateSecureBudget,
} from '../services/api';
import type { AppConfig, BudgetInput, FinancialPeriod, Transaction, TransactionInput, TransactionUpdateInput } from '../types/transaction';

const DEFAULT_CONFIG: AppConfig = { currency: '₹', monthlyBudget: '0.00', budgets: {} };

function periodKeyOf(period: FinancialPeriod | undefined): string {
  return period ? `${period.month}|${period.today}` : '';
}

/**
 * period (optional): the viewed month and the user's local date. When it
 * changes, data reloads quietly (no full-screen loading state) under the same
 * owner/revision guards; without a period the server uses its own date.
 */
export function useTransactions(
  accessToken: string | null | undefined,
  identityKey: string | null | undefined,
  period?: FinancialPeriod,
) {
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const owner = useMemo(() => ({ accessToken, identityKey }), [accessToken, identityKey]);
  const activeOwner = useRef<typeof owner | null>(null);
  const requestRevision = useRef(0);
  const periodKey = periodKeyOf(period);
  const periodRef = useRef(period);
  const loadedPeriodKey = useRef(periodKey);

  const clearData = useCallback(() => {
    setTxns([]);
    setConfig(DEFAULT_CONFIG);
  }, []);

  const load = useCallback(async (quiet: boolean) => {
    // Old mutation callbacks can also reach refresh after an account switch.
    if (activeOwner.current !== owner) return false;
    const revision = ++requestRevision.current;
    if (!accessToken || !identityKey) {
      clearData();
      setLoading(false);
      setError(null);
      return false;
    }

    if (!quiet) setLoading(true);
    const isCurrent = () => activeOwner.current === owner && requestRevision.current === revision;
    try {
      const requestPeriod = periodRef.current;
      const rawData = requestPeriod
        ? await fetchSecureDashboardData(accessToken, requestPeriod)
        : await fetchSecureDashboardData(accessToken);
      if (!isCurrent()) return false;
      setTxns(rawData.transactions || []);
      setConfig(rawData.config || DEFAULT_CONFIG);
      setError(null);
      setLoading(false);
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      console.error('API Connection Error:', error);
      clearData();
      setError(error instanceof Error ? error.message : 'Unable to load dashboard data');
      setLoading(false);
      return false;
    }
  }, [accessToken, clearData, identityKey, owner]);

  const refresh = useCallback(() => load(false), [load]);
  // After a save or delete, reload quietly: the dashboard stays mounted, so the
  // user keeps their screen, filters and selected day (BUG-026). The visible
  // loading state is only for the first load, account changes and "Try again".
  const reloadAfterChange = useCallback(() => load(true), [load]);

  const addTransaction = useCallback(async (transaction: TransactionInput) => {
    await createSecureTransaction(accessToken, transaction);
    await reloadAfterChange();
  }, [accessToken, reloadAfterChange]);

  const removeTransaction = useCallback(async (transactionId: string) => {
    await deleteSecureTransaction(accessToken, transactionId);
    await reloadAfterChange();
  }, [accessToken, reloadAfterChange]);

  const editTransaction = useCallback(async (transactionId: string, transaction: TransactionUpdateInput) => {
    await updateSecureTransaction(accessToken, transactionId, transaction);
    await reloadAfterChange();
  }, [accessToken, reloadAfterChange]);

  const addBudget = useCallback(async (budget: BudgetInput) => {
    await createSecureBudget(accessToken, budget);
    await reloadAfterChange();
  }, [accessToken, reloadAfterChange]);

  const editBudget = useCallback(async (budgetId: string, budget: BudgetInput) => {
    await updateSecureBudget(accessToken, budgetId, budget);
    await reloadAfterChange();
  }, [accessToken, reloadAfterChange]);

  const removeBudget = useCallback(async (budgetId: string) => {
    await deleteSecureBudget(accessToken, budgetId);
    await reloadAfterChange();
  }, [accessToken, reloadAfterChange]);

  // Keep the latest period visible to requests; declared before the owner
  // effect so a fresh owner's first request already uses it.
  useLayoutEffect(() => {
    periodRef.current = period;
  });

  // Invalidate at commit, before paint or asynchronous request continuations.
  // A fresh owner also distinguishes A -> B -> A from A's first lifetime.
  useLayoutEffect(() => {
    activeOwner.current = owner;
    loadedPeriodKey.current = periodKeyOf(periodRef.current);
    clearData();
    void refresh();
    return () => {
      activeOwner.current = null;
      requestRevision.current += 1;
    };
  }, [clearData, owner, refresh]);

  // Viewed month or local date changed for the same owner: reload quietly.
  // The revision guard discards any response for the previous period.
  useLayoutEffect(() => {
    if (loadedPeriodKey.current === periodKey) return;
    loadedPeriodKey.current = periodKey;
    void load(true);
  }, [load, periodKey]);

  return {
    txns,
    config,
    loading,
    error,
    refresh,
    addTransaction,
    editTransaction,
    removeTransaction,
    addBudget,
    editBudget,
    removeBudget,
    setLoading,
  };
}
