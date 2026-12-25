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

export type SaveResult = 'added' | 'already-saved';

/** An entry whose save was not confirmed. Reusing its id makes saving again safe. */
type UnconfirmedEntry = {
  user: string;
  id: string;
  /** A later load showed that the server has it. */
  stored: boolean;
  /** The user closed its form, so what they enter next may be something new. */
  closed: boolean;
};

const ALREADY_LISTED = 'This exact entry was already saved, so nothing was added. Save again only if you want a second one.';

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
  const unconfirmedEntry = useRef<UnconfirmedEntry | null>(null);
  const owner = useMemo(() => ({ accessToken, identityKey }), [accessToken, identityKey]);
  const activeOwner = useRef<typeof owner | null>(null);
  // The user whose data is held, across renewals of that user's access token.
  const shownUser = useRef<string | null>(null);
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
      const entry = unconfirmedEntry.current;
      if (entry && entry.user === identityKey && rawData.transactions?.some((txn) => txn.id === entry.id)) entry.stored = true;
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
  // A write can outlast its access token. Reload with the current one, for the same user only.
  const latestLoad = useRef(load);
  useLayoutEffect(() => { latestLoad.current = load; });
  const reloadForSameUser = useCallback(() => (
    activeOwner.current?.identityKey === identityKey ? latestLoad.current(true) : Promise.resolve(false)
  ), [identityKey]);
  // After a save or delete, reload quietly: the dashboard stays mounted, so the
  // user keeps their screen, filters and selected day (BUG-026). The visible
  // loading state is only for the first load, account changes and "Try again".
  // The change is already confirmed here, so a slow reload must not hold the form:
  // someone who gives up on "Saving..." would enter the same record again.
  const reloadAfterChange = useCallback(() => waitAtMost(reloadForSameUser(), RELOAD_WAIT_MS), [reloadForSameUser]);

  const change = useCallback(async <T,>(write: () => Promise<T>): Promise<T> => {
    let result: T;
    try {
      result = await write();
    } catch (error) {
      // Writes are never repeated automatically. Show what the server now holds.
      const settledElsewhere = error instanceof ApiRequestError && (error.failure === 'conflict' || error.failure === 'not-found');
      if (settledElsewhere || isUnconfirmedWrite(error)) void reloadForSameUser();
      throw error;
    }
    await reloadAfterChange();
    return result;
  }, [reloadAfterChange, reloadForSameUser]);

  const addTransaction = useCallback((transaction: TransactionInput): Promise<SaveResult> => {
    const user = identityKey ?? '';
    const previous = unconfirmedEntry.current;
    // Known to be saved and its form is closed: that entry is finished, so this is a new one.
    const finished = previous !== null && previous.stored && previous.closed;
    const entry: UnconfirmedEntry = previous !== null && previous.user === user && !finished
      ? previous : { user, id: crypto.randomUUID(), stored: false, closed: false };
    unconfirmedEntry.current = entry;
    const fromClosedForm = entry.closed;
    const settle = () => { if (unconfirmedEntry.current === entry) unconfirmedEntry.current = null; };
    return change(async () => {
      try {
        const created = await createSecureTransaction(accessToken, { ...transaction, id: entry.id });
        settle();
        if (created !== false) return 'added';
        // From an earlier, closed form this may be a genuine second purchase. Never
        // drop it silently: say so, and let the next save add it.
        if (fromClosedForm) throw new ApiRequestError('conflict', ALREADY_LISTED);
        return 'already-saved';
      } catch (error) {
        // Already stored with other details: the next save is a separate entry.
        if (error instanceof ApiRequestError && error.failure === 'conflict') settle();
        throw error;
      }
    });
  }, [accessToken, change, identityKey]);

  const closeEntryForm = useCallback(() => {
    if (unconfirmedEntry.current) unconfirmedEntry.current.closed = true;
  }, []);

  const removeTransaction = useCallback((transactionId: string) => (
    change(() => deleteSecureTransaction(accessToken, transactionId))
  ), [accessToken, change]);

  const editTransaction = useCallback((transactionId: string, transaction: TransactionUpdateInput) => (
    change(() => updateSecureTransaction(accessToken, transactionId, transaction))
  ), [accessToken, change]);

  const addBudget = useCallback((budget: BudgetInput) => (
    change<void>(async () => { await createSecureBudget(accessToken, budget); })
  ), [accessToken, change]);

  const editBudget = useCallback((budgetId: string, budget: BudgetInput) => (
    change<void>(async () => { await updateSecureBudget(accessToken, budgetId, budget); })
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
    // A renewed token for the same user keeps the data and reloads quietly. Anyone
    // else, including nobody, starts from nothing.
    const sameUser = Boolean(accessToken && identityKey) && shownUser.current === identityKey;
    shownUser.current = accessToken && identityKey ? identityKey : null;
    if (!sameUser) clearData();
    void load(sameUser);
    return () => {
      activeOwner.current = null;
      requestRevision.current += 1;
      activeLoad.current?.abort();
    };
  }, [accessToken, clearData, identityKey, load, owner]);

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
    closeEntryForm,
    editTransaction,
    removeTransaction,
    addBudget,
    editBudget,
    removeBudget,
    setLoading,
  };
}
