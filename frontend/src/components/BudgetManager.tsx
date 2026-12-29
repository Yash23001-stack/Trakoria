import { useMemo, useRef, useState } from 'react';
import type { Budget, BudgetInput, Transaction } from '../types/transaction';
import { toPaise } from '../utils/money';
import { useMoney } from '../utils/moneyFormat';
import BudgetCard from './budgets/BudgetCard';
import BudgetForm from './budgets/BudgetForm';
import PaceGuide from './budgets/PaceGuide';
import { useEscapeToClose } from './ui/useEscapeToClose';

interface BudgetManagerProps {
  budgets: Budget[];
  txns: Transaction[];
  onAddBudget: (budget: BudgetInput) => Promise<void>;
  onEditBudget: (budgetId: string, budget: BudgetInput) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

export default function BudgetManager({
  budgets,
  txns,
  onAddBudget,
  onEditBudget,
  onDeleteBudget,
}: BudgetManagerProps) {
  const money = useMoney();
  const [editingId, setEditingId] = useState<string | null>(null);
  const editing = budgets.find((budget) => budget.id === editingId) ?? null;
  const [saved, setSaved] = useState('');
  const formHeading = useRef<HTMLHeadingElement>(null);
  // BUG-027: deleting a budget asks first, like deleting a transaction.
  const [deleting, setDeleting] = useState<Budget | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const cancelDelete = () => {
    if (deleteBusy) return;
    setDeleting(null);
    setDeleteError('');
  };
  useEscapeToClose(Boolean(deleting), cancelDelete);
  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await onDeleteBudget(deleting.id);
      setDeleting(null);
    } catch (deleteFailure) {
      setDeleteError(deleteFailure instanceof Error ? deleteFailure.message : 'Unable to delete budget.');
    } finally {
      setDeleteBusy(false);
    }
  };

  // Fallback only for legacy payloads without server-computed spend.
  const spentByCategory = useMemo(() => txns.reduce<Record<string, number>>((totals, txn) => {
    if (String(txn.type).toLowerCase() !== 'expense') return totals;
    const key = txn.category.toLowerCase();
    totals[key] = (totals[key] || 0) + toPaise(txn.amount);
    return totals;
  }, {}), [txns]);

  const save = async (budget: BudgetInput) => {
    setSaved('');
    if (editing) await onEditBudget(editing.id, budget);
    else await onAddBudget(budget);
    setEditingId(null);
    setSaved(`Your ${budget.category} budget is saved.`);
  };

  return (
    <section className="rounded-xl border border-[#252930] bg-[#111317] p-4 md:p-6">
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">Budgets</h2>
        {/* The form is below the list: a shortcut for long lists and phones. */}
        {budgets.length > 0 && !editing && (
          <button type="button" onClick={() => { setSaved(''); formHeading.current?.focus(); }} className="min-h-11 rounded-md border border-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#4ADE80]">+ New budget</button>
        )}
      </div>
      {budgets.length === 0 ? (
        <div className="mb-5 mt-3 text-sm text-[#A3A8B0]">
          <p className="text-lg font-bold text-[#ECEAE4]">No budgets yet. Plan your first one.</p>
          <p className="mt-2 max-w-2xl">A budget is the most you want to spend on one category, such as food. Trakoria adds up your expenses and shows what is left, so you notice early if you are spending too fast.</p>
        </div>
      ) : (
        <div className="mb-5">
          <p className="mt-1 text-xs text-[#858B95]">What you planned, what you spent and what is left</p>
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {budgets.map((budget) => {
              const spent = budget.spent !== undefined && budget.spent !== null ? toPaise(budget.spent) : spentByCategory[budget.category] ?? 0;
              const remaining = budget.remaining !== undefined && budget.remaining !== null ? toPaise(budget.remaining) : toPaise(budget.amount) - spent;
              return (
                <BudgetCard
                  key={budget.id}
                  budget={budget}
                  txns={txns}
                  spent={spent}
                  remaining={remaining}
                  onEdit={() => { setSaved(''); setEditingId(budget.id); }}
                  onDelete={() => { setSaved(''); setDeleteError(''); setDeleting(budget); }}
                />
              );
            })}
          </div>
          <PaceGuide />
        </div>
      )}
      <BudgetForm key={editing?.id ?? 'new'} editing={editing} headingRef={formHeading} onSave={save} onCancel={() => setEditingId(null)} />
      <p role="status" className={saved ? 'mt-3 text-sm text-[#4ADE80]' : undefined}>{saved}</p>
      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="delete-budget-title">
          <div className="w-full max-w-md rounded-xl border border-[#353A42] bg-[#111317] p-5">
            <h2 id="delete-budget-title" className="text-lg font-bold text-white">Delete this budget?</h2>
            <p className="mt-2 text-xs text-[#A3A8B0]">
              {deleting.category} · {deleting.period} · {money(toPaise(deleting.amount), { decimals: 'auto' })}
            </p>
            <p className="mt-3 text-xs text-[#A3A8B0]">Your transactions are not affected; only this spending limit is removed.</p>
            {deleteError && <div role="alert" className="mt-3 text-[10px] uppercase tracking-widest text-[#FF7A6B]">{deleteError}</div>}
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" onClick={cancelDelete} disabled={deleteBusy} className="rounded-md border border-[#353A42] px-4 py-2 text-[10px] uppercase tracking-widest text-[#A3A8B0] hover:text-white">Cancel<span className="hidden lg:inline"> Esc</span></button>
              <button type="button" onClick={() => void confirmDelete()} disabled={deleteBusy} className="rounded-md bg-[#FF7A6B] px-4 py-2 text-[10px] uppercase tracking-widest font-bold text-black disabled:opacity-60">
                {deleteBusy ? 'Deleting...' : 'Delete budget'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
