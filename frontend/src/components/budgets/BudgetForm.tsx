import { FormEvent, useEffect, useRef, useState, type RefObject } from 'react';
import type { Budget, BudgetInput, BudgetPeriod } from '../../types/transaction';
import { categoryNames, useCategoryStore } from '../../utils/categories';
import { budgetStart, dayLabel } from '../../utils/date';
import { parseMoneyInput, toPaise } from '../../utils/money';
import { useMoney } from '../../utils/moneyFormat';
import FilterDropdown, { type SelectOption } from '../ui/FilterDropdown';

const PERIOD_OPTIONS: SelectOption<BudgetPeriod>[] = [
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
  { value: 'custom', label: 'Custom' },
];
const PERIOD_HINTS: Record<BudgetPeriod, string> = {
  weekly: 'Starts again every Monday',
  monthly: 'Starts again on the 1st',
  yearly: 'Starts again on 1 January',
  custom: 'Runs once, between your dates',
};
const PERIOD_PLANS: Record<BudgetPeriod, string> = {
  weekly: 'Each week', monthly: 'Each month', yearly: 'Each year', custom: 'Between these dates',
};

const FIELD = 'flex flex-col gap-1 text-[10px] uppercase tracking-widest text-[#A3A8B0]';
const INPUT = 'h-11 w-full min-w-0 rounded-md border border-[#353A42] bg-black px-3 text-xs text-white outline-none';
const HINT = 'mt-1 text-xs text-[#858B95]';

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

  return { category, amount: parsedAmount, period, start_date: normalizedStart, end_date: normalizedEnd || null };
}

/** Adds a budget, or changes `editing`. Give it a new key when `editing` changes. */
export default function BudgetForm({ editing, headingRef, onSave, onCancel }: {
  editing: Budget | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onSave: (budget: BudgetInput) => Promise<void>;
  onCancel: () => void;
}) {
  const money = useMoney();
  const [chosen, setCategory] = useState(editing?.category ?? '');
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [period, setPeriod] = useState<BudgetPeriod>(editing?.period ?? 'monthly');
  // Until the user changes the date (null), the start follows the chosen period.
  const [pickedStart, setStartDate] = useState<string | null>(editing ? dateOnly(editing.start_date) : null);
  const startDate = pickedStart ?? budgetStart(period);
  const [endDate, setEndDate] = useState(dateOnly(editing?.end_date));
  const [datesOpen, setDatesOpen] = useState(Boolean(editing));
  const showDates = datesOpen || period === 'custom';
  // A budget being edited may use a hidden category: keep offering that one.
  const options = categoryNames(useCategoryStore().categories, 'expense', editing?.category);
  const category = options.includes(chosen) ? chosen : options[0] ?? '';
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const startRef = useRef<HTMLInputElement>(null);

  // On a phone the form can be off screen: bring it into view when editing starts.
  // Only the id counts: a background refresh must not move the focus again.
  const editingId = editing?.id;
  useEffect(() => {
    if (editingId) headingRef.current?.focus();
  }, [editingId, headingRef]);
  const focusDates = useRef(false);
  useEffect(() => {
    if (!datesOpen || !focusDates.current) return;
    focusDates.current = false;
    startRef.current?.focus();
  }, [datesOpen]);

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
      await onSave(nextBudget);
      setCategory('');
      setAmount('');
      setPeriod('monthly');
      setStartDate(null);
      setEndDate('');
      setDatesOpen(false);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to save budget.');
    } finally {
      setSaving(false);
    }
  };

  const validAmount = parseMoneyInput(amount);
  return (
    <form onSubmit={handleSubmit} noValidate aria-labelledby="budget-form-title" className="rounded-lg border border-[#353A42] bg-[#0B0D10] p-4">
      <h3 id="budget-form-title" ref={headingRef} tabIndex={-1} className="scroll-mt-4 text-sm font-bold text-[#ECEAE4]">
        {editing ? `Change your ${editing.category} budget` : 'New budget'}
      </h3>
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div>
          <label className={FIELD}>
            Category
            <FilterDropdown label="Budget category" value={category} options={options.length > 0 ? options.map((option) => ({ value: option, label: option })) : [{ value: '', label: 'All hidden' }]} onChange={setCategory} />
          </label>
          <p className={HINT}>What the budget is for</p>
        </div>
        <div>
          <label className={FIELD}>
            Amount
            <input type="number" min="0" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} aria-describedby="budget-amount-hint" className={INPUT} placeholder="0" />
          </label>
          <p id="budget-amount-hint" className={HINT}>The most you plan to spend</p>
        </div>
        <div>
          <label className={FIELD}>
            Period
            <FilterDropdown label="Budget period" value={period} options={PERIOD_OPTIONS} onChange={setPeriod} />
          </label>
          <p className={HINT}>{PERIOD_HINTS[period]}</p>
        </div>
      </div>
      <div hidden={!showDates} className="mt-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={FIELD}>
            Start date
            <input ref={startRef} type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} className={INPUT} />
          </label>
          <label className={FIELD}>
            {period === 'custom' ? 'End date' : 'End date · optional'}
            <input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} className={INPUT} />
          </label>
        </div>
      </div>
      <p className="mt-4 text-xs text-[#A3A8B0]">
        {validAmount && category && `${PERIOD_PLANS[period]} you plan to spend up to ${money(toPaise(validAmount), { decimals: 'auto' })} on ${category}. `}
        {startDate && `Expenses from ${dayLabel(startDate)}${endDate ? ` to ${dayLabel(endDate)}` : ''} count, including ones you already added. `}
        After you save, you see how much is left.
      </p>
      {!showDates && (
        <button type="button" onClick={() => { focusDates.current = true; setDatesOpen(true); }} className="min-h-11 text-xs text-[#4ADE80] underline">Change dates</button>
      )}
      {error && <div role="alert" className="mt-3 text-xs text-[#FF7A6B]">{error}</div>}
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <button type="submit" disabled={saving} className="h-11 rounded-md bg-[#4ADE80] px-6 text-xs font-bold uppercase tracking-[0.12em] text-[#06130A] transition-colors hover:bg-[#6BE796] disabled:opacity-60">
          {saving ? 'Saving...' : editing ? 'Update Budget' : 'Add Budget'}
        </button>
        {editing && (
          <button type="button" onClick={onCancel} disabled={saving} className="h-11 rounded-md border border-[#353A42] px-4 text-[10px] uppercase tracking-widest text-[#A3A8B0] hover:text-white">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
