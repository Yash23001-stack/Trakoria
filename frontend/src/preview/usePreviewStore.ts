import { useCallback, useMemo, useRef, useState } from 'react';
import type { BudgetInput, DashboardData, Transaction, TransactionInput, TransactionUpdateInput } from '../types/transaction';
import { todayISO } from '../utils/date';
import { previewConfig } from './previewBudgets';
import { openingMonth, sampleBudgets, sampleTransactions, type PreviewBudget } from './previewData';

/**
 * Everything the preview shows and changes, in the memory of this page only. It has no access
 * to the API, the session or browser storage: do not import services here (a test checks it).
 */
export function usePreviewStore() {
  const [today] = useState(() => todayISO());
  const [month, setMonth] = useState(() => openingMonth(today));
  const [txns, setTxns] = useState<Transaction[]>(() => sampleTransactions(today));
  const [budgets, setBudgets] = useState<PreviewBudget[]>(() => sampleBudgets(today));
  const added = useRef(0);
  const nextId = () => `yours-${String(++added.current).padStart(4, '0')}`;

  const config = useMemo(() => previewConfig(budgets, txns, month, today), [budgets, month, today, txns]);
  const monthTxns = useMemo(() => txns.filter((txn) => txn.date.startsWith(month)), [month, txns]);
  const loadMonth = useCallback(async (other: string): Promise<DashboardData> => ({
    config: previewConfig(budgets, txns, other, today),
    transactions: txns.filter((txn) => txn.date.startsWith(other)),
  }), [budgets, today, txns]);

  return {
    month, setMonth, txns: monthTxns, config, loadMonth,
    addTransaction: async (entry: TransactionInput) => { setTxns((current) => [...current, { ...entry, id: nextId() }]); },
    editTransaction: async (id: string, change: TransactionUpdateInput) => {
      setTxns((current) => current.map((txn) => (txn.id === id ? { ...txn, ...change } : txn)));
    },
    removeTransaction: async (id: string) => { setTxns((current) => current.filter((txn) => txn.id !== id)); },
    addBudget: async (budget: BudgetInput) => { setBudgets((current) => [...current, { ...budget, id: nextId() }]); },
    editBudget: async (id: string, budget: BudgetInput) => {
      setBudgets((current) => current.map((item) => (item.id === id ? { ...budget, id } : item)));
    },
    removeBudget: async (id: string) => { setBudgets((current) => current.filter((budget) => budget.id !== id)); },
  };
}
