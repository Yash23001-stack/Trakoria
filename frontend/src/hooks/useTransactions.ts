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
import { ApiRequestError, isUnconfirmedWrite } from '../services/http';
import { readWithRetry, waitAtMost } from '../services/retry';
import type { AppConfig, BudgetInput, FinancialPeriod, Transaction, TransactionInput, TransactionUpdateInput } from '../types/transaction';

const DEFAULT_CONFIG: AppConfig = { currency: '₹', monthlyBudget: '0.00', budgets: {} };

/** A confirmed save returns after at most this long; its reload continues behind the screen. */
export const RELOAD_WAIT_MS = 3_000;

function periodKeyOf(period: FinancialPeriod | undefined): string {
  return period ? `${period.month}|${period.today}` : '';
}

/**
 * period (optional): the viewed month and the user's local date. When it
 * changes, data reloads quietly (no full-screen loading state) under the same
 * owner/revision guards; without a period the server uses its own date.
 *
 * Loads retry through temporary failures. A failed load never removes data that
 * was already shown: `error` is set and the data stays. `dataReady` is false while
 * the held data belongs to another month, so it is never presented as this one.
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
  const [reconnecting, setReconnecting] = useState(false);
  // The month the held data belongs to; null when nothing is held.
  const [loadedMonth, setLoadedMonth] = useState<string | null>(null);
  const loadedMonthRef = useRef<string | null>(null);
  const activeLoad = useRef<AbortController | null>(null);
  // The id of an entry whose save has not been confirmed. Reusing it makes saving again safe.
  const unconfirmedEntry = useRef<{ user: string; id: string } | null>(null);
  const owner = useMemo(() => ({ accessToken, identityKey }), [accessToken, identityKey]);
  const activeOwner = useRef<typeof owner | null>(null);
  const requestRevision = useRef(0);
  const periodKey = periodKeyOf(period);
  const periodRef = useRef(period);
  const loadedPeriodKey = useRef(periodKey);

  const markLoaded = useCallback((month: string | null) => {
    loadedMonthRef.current = month;
    setLoadedMonth(month);
  }, []);

  const clearData = useCallback(() => {
    markLoaded(null);
    setTxns([]);
    setConfig(DEFAULT_CONFIG);
  }, [markLoaded]);

  const load = useCallback(async (quiet: boolean) => {
    // Old mutation callbacks can also reach refresh after an account switch.
    if (activeOwner.current !== owner) return false;
    const revision = ++requestRevision.current;
    activeLoad.current?.abort();
    setReconnecting(false);
    if (!accessToken || !identityKey) {
      clearData();
      setLoading(false);
      setError(null);
      return false;
    }

    const requestPeriod = periodRef.current;
    const month = requestPeriod?.month ?? '';
    // The full-screen state is only for having nothing to show.
    if (!quiet && loadedMonthRef.current === null) setLoading(true);
    if (loadedMonthRef.current !== month) setError(null);
    const isCurrent = () => activeOwner.current === owner && requestRevision.current === revision;
    const controller = new AbortController();
    activeLoad.current = controller;
    try {
      const rawData = await readWithRetry(() => (requestPeriod
        ? fetchSecureDashboardData(accessToken, requestPeriod)
        : fetchSecureDashboardData(accessToken)), {
        signal: controller.signal,
        onRetry: () => { if (isCurrent()) setReconnecting(true); },
      });
      if (!isCurrent()) return false;
      setTxns(rawData.transactions || []);
      setConfig(rawData.config || DEFAULT_CONFIG);
      markLoaded(month);
      setError(null);
      return true;
    } catch (error) {
      if (!isCurrent()) return false;
      console.error('API Connection Error:', error);
      setError(error instanceof Error ? error.message : 'Unable to load dashboard data');
      return false;
    } finally {
      if (isCurrent()) {
        setReconnecting(false);
        setLoading(false);
      }
    }
  }, [accessToken, clearData, identityKey, markLoaded, owner]);

  const refresh = useCallback(() => load(false), [load]);
  // After a save or delete, reload quietly: the dashboard stays mounted, so the
  // user keeps their screen, filters and selected day (BUG-026). The visible
  // loading state is only for the first load, account changes and "Try again".
  // The change is already confirmed here, so a slow reload must not hold the form:
  // someone who gives up on "Saving..." would enter the same record again.
  const reloadAfterChange = useCallback(() => waitAtMost(load(true), RELOAD_WAIT_MS), [load]);

  const change = useCallback(async (write: () => Promise<unknown>) => {
    try {
      await write();
    } catch (error) {
      // Writes are never repeated automatically. Show what the server now holds.
      const settledElsewhere = error instanceof ApiRequestError && (error.failure === 'conflict' || error.failure === 'not-found');
      if (settledElsewhere || isUnconfirmedWrite(error)) void load(true);
      throw error;
    }
    await reloadAfterChange();
  }, [load, reloadAfterChange]);

  const addTransaction = useCallback((transaction: TransactionInput) => {
    const user = identityKey ?? '';
    const entry = unconfirmedEntry.current?.user === user
      ? unconfirmedEntry.current : { user, id: crypto.randomUUID() };
    unconfirmedEntry.current = entry;
    const settle = () => { if (unconfirmedEntry.current === entry) unconfirmedEntry.current = null; };
    return change(async () => {
      try {
        await createSecureTransaction(accessToken, { ...transaction, id: entry.id });
        settle();
      } catch (error) {
        // Already stored with other details: the next save is a separate entry.
        if (error instanceof ApiRequestError && error.failure === 'conflict') settle();
        throw error;
      }
    });
  }, [accessToken, change, identityKey]);

  const removeTransaction = useCallback((transactionId: string) => (
    change(() => deleteSecureTransaction(accessToken, transactionId))
  ), [accessToken, change]);

  const editTransaction = useCallback((transactionId: string, transaction: TransactionUpdateInput) => (
    change(() => updateSecureTransaction(accessToken, transactionId, transaction))
  ), [accessToken, change]);

  const addBudget = useCallback((budget: BudgetInput) => (
    change(() => createSecureBudget(accessToken, budget))
  ), [accessToken, change]);

  const editBudget = useCallback((budgetId: string, budget: BudgetInput) => (
    change(() => updateSecureBudget(accessToken, budgetId, budget))
  ), [accessToken, change]);

  const removeBudget = useCallback((budgetId: string) => (
    change(() => deleteSecureBudget(accessToken, budgetId))
  ), [accessToken, change]);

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
      activeLoad.current?.abort();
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
    dataReady: loadedMonth !== null && loadedMonth === (period?.month ?? ''),
    reconnecting,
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
