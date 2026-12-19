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
import type { AppConfig, BudgetInput, Transaction, TransactionInput, TransactionUpdateInput } from '../types/transaction';

const DEFAULT_CONFIG: AppConfig = { currency: '₹', monthlyBudget: 19800, budgets: {} };

export function useTransactions(accessToken: string | null | undefined, identityKey: string | null | undefined) {
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [config, setConfig] = useState<AppConfig>(DEFAULT_CONFIG);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const owner = useMemo(() => ({ accessToken, identityKey }), [accessToken, identityKey]);
  const activeOwner = useRef<typeof owner | null>(null);
  const requestRevision = useRef(0);

  const clearData = useCallback(() => {
    setTxns([]);
    setConfig(DEFAULT_CONFIG);
  }, []);

  const refresh = useCallback(async () => {
    // Old mutation callbacks can also reach refresh after an account switch.
    if (activeOwner.current !== owner) return false;
    const revision = ++requestRevision.current;
    if (!accessToken || !identityKey) {
      clearData();
      setLoading(false);
      setError(null);
      return false;
    }

    setLoading(true);
    const isCurrent = () => activeOwner.current === owner && requestRevision.current === revision;
    try {
      const rawData = await fetchSecureDashboardData(accessToken);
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

  const addTransaction = useCallback(async (transaction: TransactionInput) => {
    await createSecureTransaction(accessToken, transaction);
    await refresh();
  }, [accessToken, refresh]);

  const removeTransaction = useCallback(async (transactionId: string) => {
    await deleteSecureTransaction(accessToken, transactionId);
    await refresh();
  }, [accessToken, refresh]);

  const editTransaction = useCallback(async (transactionId: string, transaction: TransactionUpdateInput) => {
    await updateSecureTransaction(accessToken, transactionId, transaction);
    await refresh();
  }, [accessToken, refresh]);

  const addBudget = useCallback(async (budget: BudgetInput) => {
    await createSecureBudget(accessToken, budget);
    await refresh();
  }, [accessToken, refresh]);

  const editBudget = useCallback(async (budgetId: string, budget: BudgetInput) => {
    await updateSecureBudget(accessToken, budgetId, budget);
    await refresh();
  }, [accessToken, refresh]);

  const removeBudget = useCallback(async (budgetId: string) => {
    await deleteSecureBudget(accessToken, budgetId);
    await refresh();
  }, [accessToken, refresh]);

  // Invalidate at commit, before paint or asynchronous request continuations.
  // A fresh owner also distinguishes A -> B -> A from A's first lifetime.
  useLayoutEffect(() => {
    activeOwner.current = owner;
    clearData();
    void refresh();
    return () => {
      activeOwner.current = null;
      requestRevision.current += 1;
    };
  }, [clearData, owner, refresh]);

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
