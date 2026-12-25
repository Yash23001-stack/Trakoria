import { FormEvent, useMemo, useState } from 'react';
import type { Budget, BudgetInput, BudgetPeriod, Transaction } from '../types/transaction';
import { categoryNames, useCategoryStore } from '../utils/categories';
import { budgetStart } from '../utils/date';
import { parseMoneyInput, ratio, toPaise } from '../utils/money';
import { useMoney } from '../utils/moneyFormat';
import FilterDropdown, { type SelectOption } from './ui/FilterDropdown';
import { useEscapeToClose } from './ui/useEscapeToClose';

interface BudgetManagerProps {
  budgets: Budget[];
  txns: Transaction[];
  onAddBudget: (budget: BudgetInput) => Promise<void>;
  onEditBudget: (budgetId: string, budget: BudgetInput) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
}

const PERIOD_SELECT_OPTIONS: SelectOption<BudgetPeriod>[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom', label: 'Custom' },
];

function dateOnly(value: string | null | undefined): string {
  const normalized = value?.trim() || '';
  const match = normalized.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : normalized;
}

function budgetInput(category: string, amount: string, period: BudgetPeriod, startDate: string, endDate: string): BudgetInput | string {
  const parsedAmount = parseMoneyInput(amount);
  const normalizedStart = dateOnly(startDate);
  const normalizedEnd = dateOnly(endDate);

  if (!category) return 'Choose a category.';
  if (!parsedAmount) return 'Enter a budget amount greater than zero, with at most two decimals (up to ₹99,99,99,999.99).';
  if (!normalizedStart) return 'Choose a start date.';
  if (period === 'custom' && !normalizedEnd) return 'Choose an end date for a custom budget.';
  if (normalizedEnd && normalizedEnd < normalizedStart) return 'End date must be after the start date.';

  return {
    category,
    amount: parsedAmount,
    period,
    start_date: normalizedStart,
    end_date: normalizedEnd || null,
  };
}

export default function BudgetManager({
  budgets,
  txns,
  onAddBudget,
  onEditBudget,
  onDeleteBudget,
}: BudgetManagerProps) {
  const money = useMoney();
  const [chosen, setCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [period, setPeriod] = useState<BudgetPeriod>('monthly');
  // Until the user changes the date (null), the start follows the chosen period.
  const [pickedStart, setStartDate] = useState<string | null>(null);
  const startDate = pickedStart ?? budgetStart(period);
  const [endDate, setEndDate] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  // A budget being edited may use a hidden category: keep offering that one.
  const edited = budgets.find((budget) => budget.id === editingId)?.category;
  const options = categoryNames(useCategoryStore().categories, 'expense', edited);
  const category = options.includes(chosen) ? chosen : options[0] ?? '';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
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

  const resetForm = () => {
    setEditingId(null);
    setCategory('');
    setAmount('');
    setPeriod('monthly');
    setStartDate(null);
    setEndDate('');
    setError('');
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextBudget = budgetInput(category, amount, period, startDate, endDate);

    if (typeof nextBudget === 'string') {
      setError(nextBudget);
      return;
    }

    setSaving(true);
    setError('');

    try {
      if (editingId) {
        await onEditBudget(editingId, nextBudget);
      } else {
        await onAddBudget(nextBudget);
      }
      resetForm();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to save budget.');
    } finally {
      setSaving(false);
    }
  };

  const startEditing = (budget: Budget) => {
    setEditingId(budget.id);
    setCategory(budget.category);
    setAmount(String(budget.amount));
    setPeriod(budget.period);
    setStartDate(dateOnly(budget.start_date));
    setEndDate(dateOnly(budget.end_date));
    setError('');
  };

  return (
    <section className="rounded-xl border border-[#252930] bg-[#111317] p-5 md:p-6">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-5">
        <div>
          <h2 className="text-[11px] uppercase tracking-[0.16em] text-[#A3A8B0]">Budgets</h2>
          <p className="mt-1 text-xs text-[#858B95]">Plan spending by category</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 gap-3 mb-4 sm:grid-cols-2 lg:grid-cols-12">
        <label className="md:col-span-2 flex flex-col gap-1 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
          Category
          <FilterDropdown label="Budget category" value={category} options={options.length > 0 ? options.map((option) => ({ value: option, label: option })) : [{ value: '', label: 'All hidden' }]} onChange={setCategory} />
        </label>
        <label className="md:col-span-2 flex flex-col gap-1 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
          Amount
          <input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} className="h-11 rounded-md border border-[#353A42] bg-black px-3 text-xs text-white outline-none" placeholder="0" />
        </label>
        <label className="md:col-span-2 flex flex-col gap-1 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
          Period
          <FilterDropdown label="Budget period" value={period} options={PERIOD_SELECT_OPTIONS} onChange={setPeriod} />
        </label>
        <label className="md:col-span-2 flex flex-col gap-1 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
          Start date
          <input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className="h-11 rounded-md border border-[#353A42] bg-black px-3 text-xs text-white outline-none" />
        </label>
        <label className="md:col-span-2 flex flex-col gap-1 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
          End date
          <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className="h-11 rounded-md border border-[#353A42] bg-black px-3 text-xs text-white outline-none" />
        </label>
        <div className="md:col-span-2 flex flex-col justify-end gap-2">
          <button type="submit" disabled={saving} className="h-11 rounded-md bg-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#06130A] transition-colors hover:bg-[#6BE796] disabled:opacity-60">
            {saving ? 'Saving...' : editingId ? 'Update Budget' : 'Add Budget'}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} className="rounded-md border border-[#353A42] px-4 py-2 text-[10px] uppercase tracking-widest text-[#A3A8B0] hover:text-white">
              Cancel
            </button>
          )}
        </div>
        <p className="text-xs text-[#A3A8B0] sm:col-span-2 lg:col-span-12">Expenses count from the start date. The end date is optional, except for a custom budget.</p>
        {error && <div role="alert" className="md:col-span-12 text-[10px] uppercase tracking-widest text-[#FF7A6B]">{error}</div>}
      </form>

      {budgets.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#353A42] p-4 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
          No budgets yet. Add a category budget to track spending.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {budgets.map((budget) => {
            const amountPaise = toPaise(budget.amount);
            const spent = budget.spent !== undefined && budget.spent !== null ? toPaise(budget.spent) : spentByCategory[budget.category] ?? 0;
            const remaining = budget.remaining !== undefined && budget.remaining !== null ? toPaise(budget.remaining) : amountPaise - spent;
            const used = Math.max(0, ratio(spent, amountPaise) * 100); // uncapped
            const inactive = budget.active === false;

            return (
              <article key={budget.id} className={`rounded-lg border border-[#252930] bg-[#0B0D10] p-4 ${inactive ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-[0.08em] text-[#ECEAE4]">{budget.category}</h3>
                    <p className="text-[10px] uppercase tracking-widest text-[#A3A8B0] mt-1">
                      {budget.period} · starts {dateOnly(budget.start_date)}
                      {budget.end_date ? ` · ends ${dateOnly(budget.end_date)}` : ''}
                    </p>
                    <p className="text-[10px] uppercase tracking-widest text-[#A3A8B0] mt-1">
                      {inactive
                        ? 'Not active in this month'
                        : budget.period_start && budget.period_end
                          ? `Counting ${dateOnly(budget.period_start)} to ${dateOnly(budget.period_end)}`
                          : ''}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-[#ECEAE4]">{money(amountPaise, { decimals: 'auto' })}</div>
                    <div className={`text-[10px] uppercase tracking-widest mt-1 ${remaining < 0 ? 'text-[#FF7A6B]' : 'text-[#4ADE80]'}`}>
                      {remaining < 0 ? `${money(-remaining, { decimals: 'auto' })} over` : `${money(remaining, { decimals: 'auto' })} left`}
                    </div>
                  </div>
                </div>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#1F232A]" aria-label={`${budget.category} budget usage`}>
                  <div className={`h-full ${used > 100 ? 'bg-[#FF7A6B]' : 'bg-[#ECEAE4]'}`} style={{ width: `${Math.min(100, used)}%` }} />
                </div>
                <div className="flex items-center justify-between gap-2 mt-3 text-[10px] uppercase tracking-widest text-[#A3A8B0]">
                  <span className={used > 100 ? 'text-[#FF7A6B]' : undefined}>Spent {money(spent, { decimals: 'auto' })} · {Math.round(used)}%</span>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => startEditing(budget)} className="min-h-11 px-3 text-[#ECEAE4] hover:text-white">Edit</button>
                    <button type="button" onClick={() => { setDeleteError(''); setDeleting(budget); }} className="min-h-11 px-3 text-[#FF7A6B]">Delete</button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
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
