import { FormEvent, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import BudgetManager from '../components/BudgetManager';
import PaceBadge from '../components/budgets/PaceBadge';
import { downloadBlob } from '../components/activity/download';
import EntryFailureNotice from '../components/ui/EntryFailureNotice';
import AccountMenu from '../components/ui/AccountMenu';
import BackButton from '../components/ui/BackButton';
import LegalReader from '../components/ui/LegalReader';
import MoreScreens from '../components/ui/MoreScreens';
import NewBadge from '../components/ui/NewBadge';
import PreviewBanner from '../preview/PreviewBanner';
import { hasUnseenRelease, markReleaseSeen } from '../releases/releases';
import { useViewStack } from '../hooks/useViewStack';
import type { LegalDocument } from '../legal/types';
import NewCategory from '../components/ui/NewCategory';
import CategoryIcon from '../components/ui/CategoryIcon';
import NavIcon from '../components/ui/NavIcon';
import SyncNotice from '../components/ui/SyncNotice';
import { ApiRequestError, isUnconfirmedWrite } from '../services/http';
import FirstSteps from '../components/ui/FirstSteps';
import FilterDropdown, { type SelectOption } from '../components/ui/FilterDropdown';
import { useEscapeToClose } from '../components/ui/useEscapeToClose';
import type {
  AppConfig,
  Budget,
  BudgetInput,
  Transaction,
  TransactionInput,
  TransactionType,
  TransactionUpdateInput,
} from '../types/transaction';
import type { LoadMonth } from '../hooks/usePreviousMonth';
import type { SaveResult } from '../hooks/useTransactions';
import type { ExportKind } from '../services/api';
import { UNIT_LABELS, explainPace, monthlyPace, outsideSpend, shownProjection } from '../utils/budgetPace';
import { describeCashFlow } from '../utils/cashFlow';
import { CategoriesContext, DEFAULT_CATEGORY_STORE, categoryNames, useCategoryStore, type CategoryStore } from '../utils/categories';
import { currentMonthKey, monthDateFromKey, monthKeysAround, monthName, shiftMonthKey, todayISO, weekdayLabel } from '../utils/date';
import { compactPaise, parseMoneyInput, ratio, sumPaise, toPaise, type Paise } from '../utils/money';
import { DEFAULT_MONEY_FORMAT, MoneyFormatContext, loadMoneyFormat, saveMoneyFormat, useMoney, type FormatMoney, type MoneyFormat } from '../utils/moneyFormat';
import { ACTIONS, DANGER_BUTTON, DELETE_BUTTON, FIELD, PRIMARY_BUTTON, SECONDARY_BUTTON } from '../utils/styles';
import { firstSection, type SettingsSection } from '../utils/settingsSections';
import HelpScreen, { type HelpTopic } from './dashboard/HelpScreen';
import InsightsScreen from './dashboard/InsightsScreen';
import SettingsScreen from './dashboard/SettingsScreen';

export type Screen = 'overview' | 'transactions' | 'budgets' | 'insights' | 'data' | 'settings' | 'help';
type DateFilter = 'month' | 'week' | 'today';
const INVALID_AMOUNT = 'Enter an amount greater than 0 with at most two decimals (up to ₹99,99,99,999.99).';

interface DashboardPageProps {
  /** Sample data for a visitor: no account, exports, support form or saved settings. See PreviewPage. */
  preview?: boolean;
  accountBoard: ReactNode;
  accountEmail?: string;
  txns: Transaction[];
  config: AppConfig;
  /** Controlled viewed month (YYYY-MM); falls back to internal state when omitted. */
  selectedMonth?: string;
  onMonthChange?: (month: string) => void;
  financialError: string | null;
  /** False while the held data belongs to another month or nothing has loaded. */
  dataReady?: boolean;
  /** A load is being retried after a temporary failure. */
  reconnecting?: boolean;
  identityVerified: boolean;
  toast: string | null;
  onLogout: () => void;
  onNotify: (message: string) => void;
  onAddTransaction: (transaction: TransactionInput) => Promise<SaveResult | void>;
  /** The user closed the add form, so a later entry may be a new one. */
  onCloseEntryForm?: () => void;
  onUpdateTransaction: (transactionId: string, transaction: TransactionUpdateInput) => Promise<void>;
  onDeleteTransaction: (transactionId: string) => Promise<void>;
  onRetryLoad: () => void | Promise<unknown>;
  onAddBudget: (budget: BudgetInput) => Promise<void>;
  onEditBudget: (budgetId: string, budget: BudgetInput) => Promise<void>;
  onDeleteBudget: (budgetId: string) => Promise<void>;
  onChangePassword: (password: string) => Promise<void>;
  /** Full account export (every transaction) from the server. */
  onExport?: (kind: ExportKind) => Promise<Blob>;
  /** Reads another month, for comparison only. */
  loadMonth?: LoadMonth;
  categories?: CategoryStore;
}

const NAV: { id: Screen; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'insights', label: 'Insights' },
  { id: 'data', label: 'Data' },
  { id: 'settings', label: 'Settings' },
  { id: 'help', label: 'Help & feedback' },
];

function monthLabel(monthKey: string) {
  const { year, month } = monthDateFromKey(monthKey);
  return `${new Date(year, month, 1).toLocaleString('en-IN', { month: 'short' })} ${year}`;
}

function isSameMonth(date: string, monthKey: string) {
  const txnDate = new Date(`${date}T00:00:00`);
  const { year, month } = monthDateFromKey(monthKey);
  return txnDate.getFullYear() === year && txnDate.getMonth() === month;
}

function displayAmount(transaction: Transaction, money: FormatMoney) {
  const value = money(Math.abs(toPaise(transaction.amount)), { decimals: true });
  return `${transaction.type.toLowerCase() === 'income' ? '+' : '-'}${value}`;
}

function budgetRisk(budget: Budget) {
  return ratio(toPaise(budget.spent), toPaise(budget.amount));
}

function byDateDesc(a: Transaction, b: Transaction) {
  return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
}

function groupedByDay(transactions: Transaction[]) {
  return transactions.reduce<Record<string, Transaction[]>>((groups, txn) => {
    groups[txn.date] = groups[txn.date] || [];
    groups[txn.date].push(txn);
    return groups;
  }, {});
}

function parseSearch(query: string, txn: Transaction) {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  const above = normalized.match(/^above\s+(\d+(?:\.\d{1,2})?)$/);
  if (above) return toPaise(txn.amount) > toPaise(above[1]);

  const below = normalized.match(/^below\s+(\d+(?:\.\d{1,2})?)$/);
  if (below) return toPaise(txn.amount) < toPaise(below[1]);

  // A date the way the list shows it, such as "28 Dec".
  if (/^\d{1,2} [a-z]/.test(normalized) && weekdayLabel(txn.date).toLowerCase().includes(` ${normalized}`)) return true;

  const haystack = `${txn.category} ${txn.note || ''} ${txn.date} ${txn.type}`.toLowerCase();
  return normalized.split(/\s+/).every((part) => haystack.includes(part));
}

function AppToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="fixed bottom-24 md:bottom-8 right-4 md:right-8 z-50 rounded-md border border-accent bg-accent-tint px-4 py-3 text-[13px] font-bold text-accent-soft shadow-2xl">
      {message}
    </div>
  );
}

function Sidebar({
  preview,
  newRelease,
  active,
  email,
  onNavigate,
  onOpenSettings,
  onLogout,
}: {
  preview: boolean;
  newRelease: boolean;
  active: Screen;
  email?: string;
  onNavigate: (screen: Screen) => void;
  onOpenSettings: (section: SettingsSection) => void;
  onLogout: () => void;
}) {
  return (
    <aside className="sticky top-0 hidden h-dvh w-72 shrink-0 flex-col gap-6 border-r border-line bg-page px-5 pb-4 pt-6 lg:flex">
      <div className="flex items-center gap-3 px-1">
        <img src="/favicon.svg" alt="" className="h-10 w-10 shrink-0 rounded-lg" />
        <div>
          <div className="text-xl font-bold leading-6 text-ink">Trakoria</div>
          <div className="text-xs text-faint">Track Money. Own Your Data.</div>
        </div>
      </div>
      <nav className="-m-1 flex min-h-0 flex-col gap-1 overflow-y-auto p-1" aria-label="Primary">
        {NAV.filter(({ id }) => !(preview && id === 'data')).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onNavigate(item.id)}
            aria-current={active === item.id ? 'page' : undefined}
            className={`flex h-11 shrink-0 items-center gap-3 rounded-md px-3 text-left text-sm transition-colors ${
              active === item.id ? 'bg-raised font-semibold text-ink shadow-[inset_2px_0_0_var(--accent)]' : 'text-muted hover:bg-panel hover:text-bright'
            }`}
          >
            <NavIcon name={item.id} />
            <span className="flex-1">{item.label}{item.id === 'help' && newRelease && <NewBadge />}</span>
          </button>
        ))}
      </nav>
      <AccountMenu preview={preview} email={email} onOpen={onOpenSettings} onLogout={onLogout} />
    </aside>
  );
}

function TopBar({
  screen,
  showMonth,
  selectedMonth,
  onMonthChange,
  onAdd,
}: {
  screen: Screen;
  showMonth: boolean;
  selectedMonth: string;
  onMonthChange: (value: string) => void;
  onAdd: () => void;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold capitalize text-ink">{screen}</h1>
        <p className="mt-1 text-xs text-muted">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short' })}</p>
      </div>
      <div className="flex items-center gap-2">
        {showMonth && <div className="field-box flex h-11 items-center rounded-md border border-line-strong bg-panel">
        <button type="button" onClick={() => onMonthChange(shiftMonthKey(selectedMonth, -1))} aria-label="Previous month" className="h-full px-3 text-lg text-muted hover:text-bright">‹</button>
        <select
          value={selectedMonth}
          onChange={(event) => onMonthChange(event.target.value)}
          aria-label="Change month"
          className="h-full appearance-none bg-panel text-center text-sm font-bold text-ink"
        >
          {Array.from(new Set([...monthKeysAround(), selectedMonth])).sort().map((key) => (
            <option key={key} value={key}>{monthLabel(key)}</option>
          ))}
        </select>
        <button type="button" onClick={() => onMonthChange(shiftMonthKey(selectedMonth, 1))} aria-label="Next month" className="h-full px-3 text-lg text-muted hover:text-bright">›</button>
        </div>}
        <button
          type="button"
          onClick={onAdd}
          className={`${PRIMARY_BUTTON} max-md:hidden`}
        >
          + Add
        </button>
      </div>
    </header>
  );
}

// Reached through "More" on phones, so "More" stays highlighted for them.
const UNDER_MORE: readonly Screen[] = ['settings', 'insights', 'data', 'help'];

function MobileNav({ newRelease, active, onNavigate, onAdd }: { newRelease: boolean; active: Screen; onNavigate: (screen: Screen) => void; onAdd: () => void }) {
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-page/95 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 backdrop-blur lg:hidden" aria-label="Mobile primary">
      {[
        ['overview', 'Home'],
        ['transactions', 'Txns'],
        ['add', '+'],
        ['budgets', 'Budgets'],
        ['settings', 'More'],
      ].map(([id, label]) => (
        <button
          key={id}
          type="button"
          onClick={() => (id === 'add' ? onAdd() : onNavigate(id as Screen))}
          className={`relative mx-auto flex h-12 min-w-12 flex-col items-center justify-center gap-1 font-bold ${
            id === 'add'
              ? 'rounded-full bg-accent text-xl text-on-accent'
              : active === id || (id === 'settings' && UNDER_MORE.includes(active))
                ? 'text-ink'
                : 'text-faint'
          }`}
          aria-label={id === 'add' ? 'Add transaction' : `Open ${label}${id === 'settings' && newRelease ? ', new version' : ''}`}
        >
          {id !== 'add' && <NavIcon name={id as Screen} />}
          <span className={id === 'add' ? undefined : 'text-[10px]'}>{label}</span>
          {id === 'settings' && newRelease && <span className="absolute right-1 top-0 h-2 w-2 rounded-full bg-accent" />}
        </button>
      ))}
    </nav>
  );
}

/** The form is gone, so name the entry and say whether it may exist. */
function closedFormFailure(entry: TransactionInput, error: unknown, money: FormatMoney): string {
  const name = `${money(toPaise(entry.amount), { decimals: true })} ${entry.category}${entry.note ? ` "${entry.note}"` : ''}`;
  if (isUnconfirmedWrite(error)) {
    return `We couldn't confirm that your last entry (${name}) was saved. Check the list before adding it again.`;
  }
  return `Your last entry (${name}) was not saved. ${error instanceof Error ? error.message : 'Please add it again.'}`;
}

/** The currency stands inside the box, so the box shows the focus: see .field-box. */
function AmountField({ value, onChange, autoFocus }: { value: string; onChange: (value: string) => void; autoFocus?: boolean }) {
  const { currency } = useContext(MoneyFormatContext);
  return (
    <label className="flex flex-col gap-2 text-[13px] text-muted">
      Amount
      <span className="field-box flex items-center rounded-md border border-line-strong bg-field px-3">
        <span className="text-sm text-muted">{currency.trim()}</span>
        <input value={value} onChange={(event) => onChange(event.target.value)} type="number" min="0" step="0.01" className="h-[42px] min-w-0 flex-1 bg-transparent px-2 text-sm text-bright" autoFocus={autoFocus} />
      </span>
    </label>
  );
}

function AddTransactionDialog({
  open,
  budgets,
  onClose,
  onSave,
  onFailedAfterClose,
}: {
  open: boolean;
  budgets: Budget[];
  onClose: () => void;
  onSave: (transaction: TransactionInput) => Promise<void>;
  /** The save failed when this form was already closed and could not show it. */
  onFailedAfterClose: (message: string) => void;
}) {
  const money = useMoney();
  const [type, setType] = useState<TransactionType>('expense');
  const [amount, setAmount] = useState('');
  const [chosen, setCategory] = useState('');
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');
  const [keepOpen, setKeepOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  // Changes when the form is closed, so a late answer cannot touch what is typed next.
  const form = useRef(0);
  // A save was sent and has not been confirmed: the entry may already exist.
  const unresolved = useRef(false);
  // The choice may have been hidden meanwhile, or belong to the other type.
  const options = categoryNames(useCategoryStore().categories, type);
  const category = options.includes(chosen) ? chosen : options[0] ?? '';
  const categoryBudgets = budgets.filter((budget) => budget.category === category && budget.active !== false);
  const matchingBudget = categoryBudgets.find((budget) => budget.period === 'monthly') ?? categoryBudgets[0];
  const matchingRemaining = matchingBudget ? toPaise(matchingBudget.remaining) : 0;
  const close = () => {
    form.current += 1;
    if (unresolved.current) {
      // Do not offer a possibly saved entry again as if it were a fresh one.
      unresolved.current = false;
      setAmount('');
      setNote('');
      setError('');
    }
    onClose();
  };
  useEscapeToClose(open, close);

  if (!open) return null;

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsedAmount = parseMoneyInput(amount);
    if (!parsedAmount) {
      setError(INVALID_AMOUNT);
      return;
    }
    if (!date) {
      setError('Choose a date.');
      return;
    }
    if (!category) {
      setError('Choose or add a category.');
      return;
    }
    const thisForm = form.current;
    const entry: TransactionInput = { type, amount: parsedAmount, category, date, note: note.trim() };
    setSaving(true);
    setError('');
    const wasUnresolved = unresolved.current;
    unresolved.current = true; // until an answer arrives, closing must assume it was saved
    try {
      await onSave(entry);
      if (form.current !== thisForm) return;
      unresolved.current = false;
      setAmount('');
      setNote('');
      if (!keepOpen) close();
    } catch (saveError) {
      if (form.current !== thisForm) {
        onFailedAfterClose(closedFormFailure(entry, saveError, money));
        return;
      }
      const settled = saveError instanceof ApiRequestError && saveError.failure === 'conflict';
      unresolved.current = !settled && (wasUnresolved || isUnconfirmedWrite(saveError));
      setError(saveError instanceof Error ? saveError.message : 'Could not add transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="add-transaction-title">
      <form onSubmit={save} className="max-h-full w-full max-w-xl overflow-y-auto rounded-xl border border-line-strong bg-panel p-5 shadow-2xl" noValidate>
        <div className="mb-5 flex">
          <div className="grid grid-cols-2 rounded-md border border-line-strong p-1">
            {(['expense', 'income'] as TransactionType[]).map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setType(option);
                  setCategory('');
                }}
                className={`rounded px-5 py-2 text-sm font-bold ${type === option ? 'bg-ink text-panel' : 'text-muted'}`}
              >
                <span className="inline-block first-letter:uppercase">{option}</span>
              </button>
            ))}
          </div>
        </div>
        <h2 id="add-transaction-title" className="sr-only">Add transaction</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <AmountField value={amount} onChange={setAmount} autoFocus />
          <label className="flex flex-col gap-2 text-[13px] text-muted">
            Date
            <input value={date} onChange={(event) => setDate(event.target.value)} type="date" className={FIELD} />
          </label>
        </div>
        <div className="mt-4">
          <div className="mb-2 text-[13px] text-muted">Category</div>
          <div className="flex flex-wrap gap-2">
            {options.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setCategory(option)}
                className={`rounded-full border px-3 py-2 text-[13px] ${category === option ? 'border-accent bg-accent-tint text-accent-soft' : 'border-line-strong text-muted'}`}
              >
                <span className="inline-block first-letter:uppercase">{option}</span>
              </button>
            ))}
            <NewCategory key={type} type={type} onAdded={setCategory} />
          </div>
          {options.length === 0 && <p className="mt-2 text-xs text-warn">Every {type} category is hidden. Show one in Settings, or add a new one.</p>}
          {matchingBudget && type === 'expense' && (
            <p className="mt-2 text-xs text-muted">
              {matchingRemaining < 0
                ? `${money(-matchingRemaining)} over in ${matchingBudget.category} (${matchingBudget.period}).`
                : `${money(matchingRemaining)} left in ${matchingBudget.category} (${matchingBudget.period}).`}
            </p>
          )}
        </div>
        <label className="mt-4 flex flex-col gap-2 text-[13px] text-muted">
          Note · optional
          <input value={note} onChange={(event) => setNote(event.target.value)} className={FIELD} placeholder="Dinner, salary, train..." />
        </label>
        <div className="mt-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <label className="flex min-h-11 items-center gap-2 text-[13px] text-muted">
            <input type="checkbox" checked={keepOpen} onChange={(event) => setKeepOpen(event.target.checked)} />
            Keep open to add another
          </label>
          <div className={ACTIONS}>
            <button type="button" onClick={close} className={SECONDARY_BUTTON}>Cancel</button>
            <button disabled={saving} className={PRIMARY_BUTTON}>{saving ? 'Saving...' : 'Save entry'}</button>
          </div>
        </div>
        {error && <div role="alert" className="mt-4 text-xs text-danger">{error}</div>}
      </form>
    </div>
  );
}

function Figure({ label, note, value, tone = 'text-ink' }: { label: string; note?: string; value: string; tone?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2.5">
      <dt className="min-w-0 text-sm text-ink">{label}{note && <span className="block text-xs text-muted">{note}</span>}</dt>
      <dd className={`shrink-0 text-base font-bold ${tone}`}>{value}</dd>
    </div>
  );
}

function Total({ label, value, tone = 'text-ink' }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`mt-1 text-xl font-bold ${tone}`}>{value}</dd>
    </div>
  );
}

const HEADLINE_TONES = { good: 'text-accent', bad: 'text-danger', plain: 'text-ink' };

function OverviewScreen({
  preview,
  txns,
  budgets,
  config,
  selectedMonth,
  onAdd,
  onNavigate,
}: {
  preview: boolean;
  txns: Transaction[];
  budgets: Budget[];
  config: AppConfig;
  selectedMonth: string;
  onAdd: () => void;
  onNavigate: (screen: Screen) => void;
}) {
  const format = useMoney();
  // Whole rupees, but a difference of a few paise is never shown as zero.
  const money: FormatMoney = (amount, options) => format(amount, options ?? (amount !== 0 && Math.abs(amount) < 100 ? { decimals: true } : undefined));
  const expenses = txns.filter((txn) => txn.type.toLowerCase() === 'expense');
  const income = txns.filter((txn) => txn.type.toLowerCase() === 'income');
  const spent = sumPaise(expenses.map((txn) => txn.amount));
  const earned = sumPaise(income.map((txn) => txn.amount));
  // Budget remaining = active monthly budgets minus their spend (decision 2026-12-19).
  // Use the server's summary when it is for the month on screen.
  const summary = config.summary && config.month === selectedMonth ? config.summary : undefined;
  const activeBudgets = budgets.filter((budget) => budget.active !== false);
  const monthlyBudgets = activeBudgets.filter((budget) => budget.period === 'monthly');
  const totalBudget = summary ? toPaise(summary.monthly_budget_total) : sumPaise(monthlyBudgets.map((budget) => budget.amount));
  // An older API counts shared categories twice; it is known by the missing field.
  const countsOnce = monthlyBudgets.every((budget) => budget.spent_after_today != null);
  const { pace, spent: budgetSpent } = monthlyPace(
    monthlyBudgets, txns, selectedMonth, todayISO(), totalBudget, summary && countsOnce ? toPaise(summary.monthly_budget_spent) : undefined,
  );
  const hasBudget = totalBudget > 0;
  const remaining = totalBudget - budgetSpent;
  const outside = summary && countsOnce ? toPaise(summary.spent_outside_budgets) : outsideSpend(monthlyBudgets, txns);
  const overlapping = (summary?.overlapping_budget_ids ?? []).length > 0;
  const usedPct = ratio(budgetSpent, totalBudget) * 100;
  const projected = shownProjection(pace);
  // Once the last day is reached the projection is simply what was spent.
  const showProjection = hasBudget && budgetSpent > 0 && pace.elapsed.phase === 'running' && pace.elapsed.daysLeft > 0 && !pace.elapsed.early;
  const tooFast = pace.status === 'over-pace' && pace.elapsed.phase === 'running' && !pace.elapsed.early;
  const progress = pace.elapsed.share;
  const planned = monthlyBudgets.length === 1 ? `your ${monthlyBudgets[0].category} budget` : 'your monthly budgets';
  const recent = [...txns].sort(byDateDesc).slice(0, 5);
  const message = describeCashFlow(earned, spent, hasBudget ? { remaining, outside, tooFast } : null, money);
  const [before, after] = message.headline.split('{amount}');

  return (
    <div className="flex flex-col gap-4">
      {budgets.length === 0 && !preview && <FirstSteps hasEntries={txns.length > 0} onAdd={onAdd} onOpen={onNavigate} />}
      <section aria-label="Net cash flow" className="rounded-xl border border-line bg-panel p-6 md:p-8">
        <h2 className="max-w-3xl text-balance break-words text-3xl font-bold leading-tight text-ink sm:text-4xl">
          {before}{message.amount && <span className={HEADLINE_TONES[message.tone]}>{message.amount}</span>}{after}
        </h2>
        {message.detail && <p className="mt-3 text-base text-muted">{message.detail}</p>}
        <dl className="mt-6 flex flex-wrap gap-x-12 gap-y-4 border-t border-line-soft pt-5">
          <Total label="Income" value={money(earned)} tone="text-income" />
          <Total label="Total expenses" value={money(spent)} />
        </dl>
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <section aria-labelledby="budget-remaining-title" className="rounded-xl border border-line bg-panel p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 id="budget-remaining-title" className="text-sm font-semibold text-muted">Budget remaining</h2>
            <button type="button" onClick={() => onNavigate('budgets')} className="-my-3 min-h-11 text-sm text-accent">{hasBudget ? 'Manage' : 'Set a budget'} →</button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <div className={`break-words text-2xl font-bold ${hasBudget && remaining < 0 ? 'text-danger' : 'text-ink'}`}>
              {hasBudget ? (remaining < 0 ? `Over by ${money(-remaining)}` : money(remaining)) : 'No budget'}
            </div>
            {hasBudget && <PaceBadge pace={pace} />}
          </div>
          {!hasBudget && <p className="mt-2 text-sm text-muted">Add a monthly budget to see how much of it remains.</p>}
          {hasBudget && (
            <>
              <div className="relative mt-4 h-2 rounded-full bg-track">
                <div className={`absolute inset-y-0 left-0 rounded-full ${usedPct > 100 ? 'bg-danger' : 'bg-ink'}`} style={{ width: `${Math.min(100, usedPct)}%` }} />
                <div className="absolute -top-1 -bottom-1 w-0.5 bg-warn" style={{ left: `min(${progress * 100}%, calc(100% - 2px))` }} />
              </div>
              <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-[13px] text-muted">
                <span className={usedPct > 100 ? 'text-danger' : undefined}>Budget {Math.round(usedPct)}% used</span>
                <span className="text-warn">{UNIT_LABELS[pace.elapsed.unit]} {Math.round(progress * 100)}% passed</span>
              </div>
              <details className="mt-2">
                <summary className="min-h-11 py-3 text-sm text-accent">How this is worked out</summary>
                <p className="text-sm text-ink">{explainPace(pace, budgetSpent, totalBudget, planned, money)}</p>
                <dl className="mt-3 divide-y divide-line-soft border-t border-line-soft">
                  <Figure label="Total budget" note={`${monthlyBudgets.length} monthly ${monthlyBudgets.length === 1 ? 'budget' : 'budgets'}`} value={money(totalBudget)} />
                  <Figure label="Spent within budgets" value={money(budgetSpent)} />
                  {outside > 0 && <Figure label="Spent outside budgets" note="Not taken from the amount remaining" value={money(outside)} />}
                  {showProjection && (
                    <Figure
                      label="Projected budget spending"
                      note={`${projected > totalBudget ? `${money(projected - totalBudget)} over` : `${money(totalBudget - projected)} under`} budget at this rate. Leaves out spending outside budgets.`}
                      value={money(projected)}
                      tone={projected > totalBudget ? 'text-warn' : undefined}
                    />
                  )}
                </dl>
                {overlapping && <p role="note" className="mt-3 text-xs text-muted">Some categories have more than one monthly budget this month. Their limits are added together, and each expense is counted once.</p>}
              </details>
            </>
          )}
          {activeBudgets.length > 0 && (
            <div className="mt-3 flex flex-col gap-4 border-t border-line pt-5">
              {[...activeBudgets].sort((a, b) => budgetRisk(b) - budgetRisk(a)).slice(0, 5).map((budget) => <BudgetRiskRow key={budget.id} budget={budget} />)}
            </div>
          )}
        </section>
        <section className="rounded-xl border border-line bg-panel p-6">
          <h2 className="border-b border-line pb-4 text-sm font-semibold text-muted">Recent</h2>
          <div className="mt-2 divide-y divide-line-soft">
            {recent.map((txn) => (
              <div key={txn.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate text-ink first-letter:uppercase">{txn.note || txn.category}</span>
                  <span className="mt-0.5 block text-[13px] text-muted first-letter:uppercase">{txn.category} · {Number(txn.date.slice(8, 10))} {monthName(txn.date.slice(0, 7), 'short')}</span>
                </span>
                <span className={txn.type.toLowerCase() === 'income' ? 'font-bold text-income' : 'font-bold text-ink'}>
                  {displayAmount(txn, money)}
                </span>
              </div>
            ))}
            {recent.length === 0 && <p className="py-6 text-sm text-muted">No recent transactions. Use Add to log your first entry.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}

function BudgetRiskRow({ budget }: { budget: Budget }) {
  const money = useMoney();
  const spentPaise = toPaise(budget.spent);
  const remainingPaise = toPaise(budget.remaining);
  const used = budgetRisk(budget) * 100; // uncapped: over budget shows e.g. 135%
  const color = used >= 90 ? 'var(--danger)' : used >= 70 ? 'var(--warn)' : 'var(--muted)';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between gap-3 text-sm">
        <span className="text-ink first-letter:uppercase">{budget.category}</span>
        <span><strong>{money(spentPaise)}</strong><span className="text-faint"> / {money(toPaise(budget.amount))} · {budget.period}</span></span>
      </div>
      <div className="h-2 rounded-full bg-track"><div className="h-2 rounded-full" style={{ width: `${Math.min(100, used)}%`, background: color }} /></div>
      <span className="text-xs" style={{ color }}>
        {remainingPaise < 0 ? `${money(-remainingPaise)} over` : `${money(remainingPaise)} left`} · {Math.round(used)}% used
      </span>
    </div>
  );
}

function TransactionsScreen({
  txns,
  selectedMonth,
  onUpdate,
  onDelete,
}: {
  txns: Transaction[];
  selectedMonth: string;
  onUpdate: (id: string, transaction: TransactionUpdateInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [type, setType] = useState<'all' | TransactionType>('all');
  const [category, setCategory] = useState('all');
  const [dateFilter, setDateFilter] = useState<DateFilter>('month');
  const [chosenDay, setSelectedDay] = useState('');
  // Applies in its own month only: elsewhere it would hide every entry, with no day marked in the calendar.
  const selectedDay = chosenDay.startsWith(selectedMonth) ? chosenDay : '';
  /** The entry whose Edit and Delete are showing. */
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  // Set at once, unlike state: a double tap arrives before the next render.
  const deleteSent = useRef(false);
  const money = useMoney();

  const categories = useMemo(() => Array.from(new Set(txns.map((txn) => txn.category))).sort(), [txns]);
  const typeOptions: SelectOption<'all' | TransactionType>[] = [
    { value: 'all', label: 'All types', short: 'Type' },
    { value: 'expense', label: 'Expense' },
    { value: 'income', label: 'Income' },
  ];
  const categoryOptions = useMemo<SelectOption<string>[]>(() => [
    { value: 'all', label: 'All categories', short: 'Category' },
    ...categories.map((cat) => ({ value: cat, label: cat })),
  ], [categories]);
  const dateOptions: SelectOption<DateFilter>[] = [
    { value: 'month', label: 'Whole month', short: 'Dates' },
    { value: 'week', label: 'Last 7 days' },
    { value: 'today', label: 'Today' },
  ];
  const filtered = useMemo(() => {
    const today = todayISO();
    const now = new Date();
    const weekStart = todayISO(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6));
    return txns
      .filter((txn) => isSameMonth(txn.date, selectedMonth))
      .filter((txn) => type === 'all' || txn.type === type)
      .filter((txn) => category === 'all' || txn.category === category)
      .filter((txn) => !selectedDay || txn.date === selectedDay)
      .filter((txn) => {
        if (dateFilter === 'today') return txn.date === today;
        if (dateFilter === 'week') return txn.date >= weekStart && txn.date <= today;
        return true;
      })
      .filter((txn) => parseSearch(search, txn))
      .sort(byDateDesc);
  }, [category, dateFilter, search, selectedDay, selectedMonth, txns, type]);

  const activeChips = [
    search && `Search: ${search}`,
    type !== 'all' && type,
    category !== 'all' && category,
    selectedDay && weekdayLabel(selectedDay),
    dateFilter !== 'month' && dateOptions.find(({ value }) => value === dateFilter)?.label,
  ].filter((chip): chip is string => Boolean(chip));
  const groups = groupedByDay(filtered);

  const clearFilters = () => {
    setSearch('');
    setType('all');
    setCategory('all');
    setDateFilter('month');
    setSelectedDay('');
  };

  const cancelDelete = () => {
    if (deleteSent.current) return;
    setDeleting(null);
    setDeleteError('');
  };
  const confirmDelete = async () => {
    if (!deleting || deleteSent.current) return;
    deleteSent.current = true;
    setDeleteBusy(true);
    setDeleteError('');
    try {
      await onDelete(deleting.id);
      setDeleting(null);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Could not delete transaction.');
    } finally {
      deleteSent.current = false;
      setDeleteBusy(false);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <section className="rounded-xl border border-line bg-panel">
        <div className="border-b border-line p-4">
          <div className="grid grid-cols-[1fr_1.3fr_1fr] gap-2 sm:grid-cols-3 sm:gap-3">
            <label className="field-box col-span-3 flex h-11 items-center gap-2 rounded-md border border-line-strong bg-field px-3">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="h-4 w-4 shrink-0 text-muted"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4" /></svg>
              <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search transactions, above 500" className="h-11 min-w-0 flex-1 bg-transparent text-sm text-bright placeholder:text-faint" />
            </label>
            <FilterDropdown label="Transaction type" value={type} options={typeOptions} onChange={setType} />
            <FilterDropdown label="Transaction category" value={category} options={categoryOptions} onChange={setCategory} />
            <FilterDropdown label="Date range" value={dateFilter} options={dateOptions} onChange={setDateFilter} align="right" />
          </div>
          {activeChips.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px]">
              <span className="text-faint">Active:</span>
              {activeChips.map((chip) => <span key={chip} className="rounded-full border border-line-strong px-3 py-1 text-ink first-letter:uppercase">{chip}</span>)}
              <button type="button" onClick={clearFilters} className="min-h-11 px-2 text-accent">Clear all</button>
            </div>
          )}
        </div>

        <div className="p-4">
          {txns.length === 0 ? (
            <StatePanel title="No transactions in this month yet" subtitle="Use Add to log income or expenses, or choose another month." />
          ) : filtered.length === 0 ? (
            <StatePanel title="No transactions match these filters" subtitle="Try another word, another day, or widen the date range." action="Clear filters" onAction={clearFilters} />
          ) : (
            <div className="flex flex-col gap-5">
              {Object.entries(groups).map(([date, rows]) => {
                const dayExpense = sumPaise(rows.filter((txn) => txn.type.toLowerCase() === 'expense').map((txn) => txn.amount));
                const dayIncome = sumPaise(rows.filter((txn) => txn.type.toLowerCase() === 'income').map((txn) => txn.amount));
                return (
                  <div key={date}>
                    <div className="mb-2 flex items-center justify-between gap-3 border-b border-line pb-2 text-[13px] text-muted">
                      <h2 className="shrink-0 font-semibold text-ink"><time dateTime={date}>{weekdayLabel(date)}</time></h2>
                      <span className="text-right">Spent {money(dayExpense)} · Income {money(dayIncome)}</span>
                    </div>
                    <div className="divide-y divide-line-soft">
                      {rows.map((txn) => (
                        <div key={txn.id}>
                          <button
                            type="button"
                            aria-expanded={openId === txn.id}
                            onClick={() => setOpenId(openId === txn.id ? null : txn.id)}
                            className="grid min-h-14 w-full grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-3 rounded-md py-2 text-left hover:bg-raised sm:px-2"
                          >
                            <CategoryIcon category={txn.category} income={txn.type.toLowerCase() === 'income'} />
                            <span className="min-w-0">
                              <span className="block break-words text-sm text-ink first-letter:uppercase">{txn.note || txn.category}</span>
                              <span className="mt-0.5 block text-[13px] text-muted first-letter:uppercase">{txn.category}</span>
                            </span>
                            <span className={txn.type.toLowerCase() === 'income' ? 'font-bold text-income' : 'font-bold text-ink'}>{displayAmount(txn, money)}</span>
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`h-4 w-4 text-muted transition-transform ${openId === txn.id ? 'rotate-180' : ''}`}><path d="M6 9l6 6 6-6" /></svg>
                          </button>
                          {openId === txn.id && (
                            <div className="flex justify-end gap-2 pb-3 sm:px-2">
                              <button type="button" onClick={() => setEditing(txn)} className={SECONDARY_BUTTON}>Edit</button>
                              <button type="button" onClick={() => { setDeleteError(''); setDeleting(txn); }} className={DELETE_BUTTON}>Delete</button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <TransactionCalendar txns={txns.filter((txn) => isSameMonth(txn.date, selectedMonth))} selectedMonth={selectedMonth} selectedDay={selectedDay} onSelect={setSelectedDay} />
      {editing && <EditTransactionDialog transaction={editing} onClose={() => setEditing(null)} onSave={async (next) => { await onUpdate(editing.id, next); setEditing(null); }} />}
      {deleting && (
        <ConfirmDialog
          title="Delete this transaction?"
          body={`${deleting.note || deleting.category} · ${displayAmount(deleting, money)}`}
          error={deleteError}
          busy={deleteBusy}
          onCancel={cancelDelete}
          onConfirm={confirmDelete}
        />
      )}
    </div>
  );
}

function TransactionCalendar({ txns, selectedMonth, selectedDay, onSelect }: { txns: Transaction[]; selectedMonth: string; selectedDay: string; onSelect: (date: string) => void }) {
  const money = useMoney();
  const { grouping } = useContext(MoneyFormatContext);
  const today = new Date();
  const { year, month } = monthDateFromKey(selectedMonth);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const blanks = Array.from({ length: new Date(year, month, 1).getDay() }, (_, i) => i);
  const totals = txns.reduce<Record<string, Paise>>((acc, txn) => {
    if (txn.type.toLowerCase() === 'expense') acc[txn.date] = (acc[txn.date] || 0) + toPaise(txn.amount);
    return acc;
  }, {});
  return (
    <aside className="rounded-xl border border-line bg-panel p-4">
      <h2 className="mb-4 text-sm font-semibold text-muted">Filter by day</h2>
      <div className="grid grid-cols-7 gap-1 text-center text-[13px] text-faint">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((day, index) => <div key={`${day}-${index}`}>{day}</div>)}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-1">
        {blanks.map((blank) => <div key={`blank-${blank}`} className="h-12" />)}
        {Array.from({ length: daysInMonth }, (_, index) => index + 1).map((day) => {
          const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
          const upcoming = new Date(`${date}T00:00:00`) > new Date(today.getFullYear(), today.getMonth(), today.getDate());
          const total = totals[date] || 0;
          return (
            <button
              key={date}
              type="button"
              disabled={upcoming}
              onClick={() => onSelect(selectedDay === date ? '' : date)}
              aria-label={`${date}${total ? `, expenses ${money(total)}` : ', no expenses'}${selectedDay === date ? ', selected' : ''}`}
              className={`min-h-12 rounded border p-1 text-left text-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${selectedDay === date ? 'border-accent bg-accent-tint' : 'border-line hover:border-ink'}`}
            >
              <span className="block text-ink">{day}</span>
              {total > 0 && <span className="block truncate text-right text-danger-soft">{compactPaise(total, grouping)}</span>}
            </button>
          );
        })}
      </div>
    </aside>
  );
}

function EditTransactionDialog({ transaction, onClose, onSave }: { transaction: Transaction; onClose: () => void; onSave: (transaction: TransactionUpdateInput) => Promise<void> }) {
  const [amount, setAmount] = useState(String(transaction.amount));
  const [category, setCategory] = useState(transaction.category);
  const { categories } = useCategoryStore();
  const [date, setDate] = useState(transaction.date);
  const [note, setNote] = useState(transaction.note || '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useEscapeToClose(true, onClose);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const parsed = parseMoneyInput(amount);
    if (!parsed) {
      setError(INVALID_AMOUNT);
      return;
    }
    if (!date) {
      setError('Choose a date.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onSave({ amount: parsed, category, date, note, type: transaction.type as TransactionType });
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save changes.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-title">
      <form onSubmit={submit} className="max-h-full w-full max-w-lg overflow-y-auto rounded-xl border border-line-strong bg-panel p-5" noValidate>
        <h2 id="edit-title" className="mb-4 text-lg font-bold text-bright">Edit transaction</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <AmountField value={amount} onChange={setAmount} />
          <label className="flex flex-col gap-2 text-[13px] text-muted">Date<input value={date} onChange={(e) => setDate(e.target.value)} type="date" className={FIELD} /></label>
          <label className="flex flex-col gap-2 text-[13px] text-muted">Category<select value={category} onChange={(e) => setCategory(e.target.value)} className={`${FIELD} capitalize`}>{categoryNames(categories, transaction.type, transaction.category).map((cat) => <option key={cat}>{cat}</option>)}</select></label>
          <label className="flex flex-col gap-2 text-[13px] text-muted">Note · optional<input value={note} onChange={(e) => setNote(e.target.value)} className={FIELD} /></label>
        </div>
        {error && <div role="alert" className="mt-4 text-xs text-danger">{error}</div>}
        <div className={`mt-5 ${ACTIONS}`}>
          <button type="button" onClick={onClose} className={SECONDARY_BUTTON}>Cancel</button>
          <button disabled={saving} className={PRIMARY_BUTTON}>{saving ? 'Saving...' : 'Save changes'}</button>
        </div>
      </form>
    </div>
  );
}

function ConfirmDialog({ title, body, error, busy, onCancel, onConfirm }: { title: string; body: string; error: string; busy: boolean; onCancel: () => void; onConfirm: () => void }) {
  useEscapeToClose(true, onCancel);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="w-full max-w-md rounded-xl border border-line-strong bg-panel p-5">
        <h2 id="confirm-title" className="text-lg font-bold text-bright">{title}</h2>
        <p className="mt-2 text-sm text-muted">{body}</p>
        <p className="mt-4 text-sm text-muted">It will also be removed from your budget totals. This cannot be undone.</p>
        {error && <div role="alert" className="mt-4 text-xs text-danger">{error}</div>}
        <div className={`mt-5 ${ACTIONS}`}>
          <button type="button" disabled={busy} onClick={onCancel} className={SECONDARY_BUTTON}>Cancel</button>
          <button type="button" disabled={busy} onClick={onConfirm} className={DANGER_BUTTON}>{busy ? 'Deleting...' : 'Delete'}</button>
        </div>
      </div>
    </div>
  );
}

function StatePanel({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong p-8 text-center">
      <h2 className="text-lg font-bold text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm text-muted">{subtitle}</p>
      {action && onAction && <button type="button" onClick={onAction} className={`mt-5 ${SECONDARY_BUTTON}`}>{action}</button>}
    </div>
  );
}

function DataScreen({ accountEmail, selectedMonth, identityVerified, onExport }: { accountEmail?: string; selectedMonth: string; identityVerified: boolean; onExport?: (kind: ExportKind) => Promise<Blob> }) {
  // Exports come from the server and contain every transaction (BUG-009);
  // the dashboard itself only holds the viewed month.
  const [busy, setBusy] = useState<ExportKind | null>(null);
  const [exportError, setExportError] = useState('');
  const runExport = async (kind: ExportKind) => {
    if (!onExport || busy) return;
    setBusy(kind);
    setExportError('');
    try {
      const blob = await onExport(kind);
      downloadBlob(blob, kind === 'csv' ? `trakoria_export_${todayISO()}.csv` : `trakoria_backup_${todayISO()}.json`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : 'Unable to export your data. Please try again.');
    } finally {
      setBusy(null);
    }
  };
  const disabled = !onExport || !identityVerified || busy !== null;
  return (
    <section className="rounded-xl border border-line bg-panel p-6">
      <h2 className="text-sm font-semibold text-muted">Data operations</h2>
      <p className="mt-3 text-sm text-muted">Exports include every transaction in {accountEmail || 'this account'}, from every month. Keep them somewhere safe: they cannot be loaded back into Trakoria yet.</p>
      {exportError && <div role="alert" className="mt-3 text-xs text-danger">{exportError}</div>}
      <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <button disabled={disabled} onClick={() => void runExport('csv')} className="rounded-md border border-line-strong p-4 text-left disabled:opacity-40"><span className="block text-sm font-bold text-bright">{busy === 'csv' ? 'Exporting...' : 'CSV'}</span><span className="text-xs text-muted">All transactions, spreadsheet-friendly</span></button>
        <button disabled={disabled} onClick={() => void runExport('json')} className="rounded-md border border-line-strong p-4 text-left disabled:opacity-40"><span className="block text-sm font-bold text-bright">{busy === 'json' ? 'Exporting...' : 'JSON'}</span><span className="text-xs text-muted">All transactions and budgets, with budget figures for {monthLabel(selectedMonth)}</span></button>
        <div className="rounded-md border border-line-strong p-4"><span className="block text-sm font-bold text-bright">Status</span><span className="text-xs text-muted">{identityVerified ? 'Signed in and ready to export' : 'Account access unavailable'}</span></div>
      </div>
    </section>
  );
}

export default function DashboardPage({
  preview = false,
  accountEmail,
  txns,
  selectedMonth: selectedMonthProp,
  onMonthChange,
  config,
  financialError,
  dataReady = true,
  reconnecting = false,
  identityVerified,
  toast,
  onLogout,
  onNotify,
  onAddTransaction,
  onCloseEntryForm,
  onUpdateTransaction,
  onDeleteTransaction,
  onRetryLoad,
  onAddBudget,
  onEditBudget,
  onDeleteBudget,
  onChangePassword,
  onExport,
  loadMonth,
  categories = DEFAULT_CATEGORY_STORE,
}: DashboardPageProps) {
  const [screen, setScreen] = useState<Screen>('overview');
  // Pages on top of a screen: a help topic or a policy.
  const overlay = useViewStack<HelpTopic | LegalDocument>();
  const topView = overlay.views.at(-1);
  const policy = typeof topView === 'object' ? topView : undefined;
  const helpTopic = overlay.views.filter((view) => typeof view === 'string').pop();
  const [newRelease, setNewRelease] = useState(() => !preview && hasUnseenRelease());
  const openPage = (view: HelpTopic | LegalDocument) => {
    if (view === 'whats-new' && newRelease) {
      markReleaseSeen();
      setNewRelease(false);
    }
    overlay.open(view);
  };
  const [settingsSection, setSettingsSection] = useState<SettingsSection>(() => firstSection(preview));
  const navigate = (next: Screen, topic?: HelpTopic) => {
    overlay.reset(topic);
    if (next !== screen) setSettingsSection(firstSection(preview));
    setScreen(next);
  };
  const openSettings = (section: SettingsSection) => {
    navigate('settings');
    setSettingsSection(section);
  };
  const [ownMonth, setOwnMonth] = useState(currentMonthKey);
  const selectedMonth = selectedMonthProp ?? ownMonth;
  const setSelectedMonth = onMonthChange ?? setOwnMonth;
  const [addOpen, setAddOpen] = useState(false);
  const [entryFailure, setEntryFailure] = useState<string | null>(null);
  const [format, setFormat] = useState<MoneyFormat>(() => (preview ? DEFAULT_MONEY_FORMAT : loadMoneyFormat()));
  const changeFormat = (next: MoneyFormat) => {
    setFormat(next);
    if (!preview) saveMoneyFormat(next);
  };
  const budgets = config.budgetItems || [];
  const monthTxns = useMemo(() => txns.filter((txn) => isSameMonth(txn.date, selectedMonth)), [selectedMonth, txns]);

  // Data, Settings and Help do not show the month, so they neither offer it nor wait for it.
  const showsMonth = !['data', 'settings', 'help'].includes(screen);
  // Never present missing data as zeros.
  const waitingForMonth = !dataReady && showsMonth;

  const addTransaction = async (transaction: TransactionInput) => {
    const result = await onAddTransaction(transaction);
    onNotify(result === 'already-saved' ? 'Already saved. Nothing was added twice.' : 'Transaction added');
  };

  return (
    <CategoriesContext.Provider value={categories}>
    <MoneyFormatContext.Provider value={format}>
    <div className="min-h-screen bg-page text-ink selection:bg-accent selection:text-on-bright">
      <div className="flex min-h-screen">
        <Sidebar preview={preview} newRelease={newRelease} active={screen} email={accountEmail} onNavigate={navigate} onOpenSettings={openSettings} onLogout={onLogout} />
        <main className="min-w-0 flex-1 px-4 pb-28 pt-5 md:px-8 lg:pb-10">
          {preview && <PreviewBanner screen={screen} />}
          <TopBar screen={screen} showMonth={showsMonth} selectedMonth={selectedMonth} onMonthChange={setSelectedMonth} onAdd={() => setAddOpen(true)} />
          <SyncNotice error={financialError} reconnecting={reconnecting} showingData={dataReady} onRetry={() => void onRetryLoad()} />
          <EntryFailureNotice message={entryFailure} onDismiss={() => setEntryFailure(null)} />
          <div className="mt-5">
            {waitingForMonth && (financialError
              ? <StatePanel title="Couldn't load this month" subtitle="Nothing was changed. Check your connection and try again." />
              : <StatePanel title="Loading this month..." subtitle="Your figures will appear here in a moment." />)}
            {policy && (
              <>
                <div className="sticky top-0 z-10 mb-2 bg-page"><BackButton label="Back" onClick={overlay.back} /></div>
                <LegalReader page={policy} onOpen={overlay.open} onContact={preview ? undefined : () => navigate('help', 'support')} />
              </>
            )}
            {/* Hidden, not removed: filters and the selected day survive a month change. */}
            <div hidden={waitingForMonth || Boolean(policy)}>
            {screen === 'overview' && <OverviewScreen preview={preview} txns={monthTxns} budgets={budgets} config={config} selectedMonth={selectedMonth} onAdd={() => setAddOpen(true)} onNavigate={navigate} />}
            {screen === 'transactions' && (
              <TransactionsScreen
                txns={txns}
                selectedMonth={selectedMonth}
                onUpdate={onUpdateTransaction}
                onDelete={onDeleteTransaction}
              />
            )}
            {screen === 'budgets' && (
              <BudgetManager
                budgets={budgets}
                txns={monthTxns}
                onAddBudget={onAddBudget}
                onEditBudget={onEditBudget}
                onDeleteBudget={onDeleteBudget}
              />
            )}
            {screen === 'insights' && <InsightsScreen txns={monthTxns} budgets={budgets} selectedMonth={selectedMonth} loadMonth={loadMonth} onOpen={navigate} />}
            {screen === 'data' && <DataScreen accountEmail={accountEmail} selectedMonth={selectedMonth} identityVerified={identityVerified} onExport={onExport} />}
            {screen === 'help' && <HelpScreen preview={preview} newRelease={newRelease} accountEmail={accountEmail} topic={helpTopic} onOpen={openPage} onBack={overlay.back} onOpenData={() => navigate('data')} />}
            {screen === 'settings' && <MoreScreens preview={preview} newRelease={newRelease} onOpen={navigate} />}
            {screen === 'settings' && (
              <SettingsScreen
                preview={preview}
                section={settingsSection}
                onSection={setSettingsSection}
                email={accountEmail}
                onLogout={onLogout}
                onChangePassword={onChangePassword}
                format={format}
                onFormatChange={changeFormat}
                onOpen={(next) => navigate(next, next === 'help' ? 'support' : undefined)}
                onDocument={overlay.open}
              />
            )}
            </div>
          </div>
        </main>
      </div>
      <MobileNav newRelease={newRelease} active={screen} onNavigate={navigate} onAdd={() => setAddOpen(true)} />
      <AddTransactionDialog open={addOpen} budgets={budgets} onClose={() => { setAddOpen(false); onCloseEntryForm?.(); }} onSave={addTransaction} onFailedAfterClose={setEntryFailure} />
      <AppToast message={toast} />
    </div>
    </MoneyFormatContext.Provider>
    </CategoriesContext.Provider>
  );
}
