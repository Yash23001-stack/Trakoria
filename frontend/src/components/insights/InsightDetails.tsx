import type { ReactNode } from 'react';
import type { Budget, Transaction } from '../../types/transaction';
import { budgetPace, coveredBy, explainPace } from '../../utils/budgetPace';
import { monthName, todayISO } from '../../utils/date';
import { budgetUse, budgetsAtRisk, byAmount, categoryChanges, incomeByCategory, type Comparison, type MonthInsights } from '../../utils/insights';
import { ratio, toPaise, type Paise } from '../../utils/money';
import { useMoney } from '../../utils/moneyFormat';
import { SECONDARY_BUTTON } from '../../utils/styles';
import PaceBadge from '../budgets/PaceBadge';

export type Detail = 'spent' | 'average' | 'kept' | 'risk';

type DetailProps = {
  month: MonthInsights;
  txns: Transaction[];
  budgets: Budget[];
  comparison: Comparison | null;
  /** How the month compares, or why it cannot be compared. */
  compared: string;
  selectedMonth: string;
};

const entries = (count: number, one = 'entry', many = 'entries') => `${count} ${count === 1 ? one : many}`;

function Row({ label, note, value, tone = 'text-ink' }: { label: string; note?: string; value: string; tone?: string }) {
  return (
    <li className="flex items-baseline justify-between gap-4 py-2.5 text-sm">
      <span className="min-w-0 break-words text-ink"><span className="inline-block first-letter:uppercase">{label}</span>{note && <span className="block text-xs text-muted">{note}</span>}</span>
      <strong className={`shrink-0 ${tone}`}>{value}</strong>
    </li>
  );
}

function Rows({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-[13px] font-semibold text-muted">{title}</h3>
      <ul className="mt-1 divide-y divide-line-soft">{children}</ul>
    </div>
  );
}

const Columns = ({ children }: { children: ReactNode }) => <div className="mt-4 grid gap-x-10 gap-y-5 md:grid-cols-2">{children}</div>;
const Lead = ({ children }: { children: ReactNode }) => <p className="max-w-3xl text-sm leading-6 text-ink">{children}</p>;

function SpentDetail({ month, comparison, compared }: DetailProps) {
  const money = useMoney();
  const count = month.categories.reduce((sum, category) => sum + category.count, 0);
  if (count === 0) return <Lead>You have no expenses in this month.</Lead>;
  const changes = comparison && comparison.spent > 0 ? categoryChanges(month, comparison).slice(0, 4) : [];
  const later = month.spent - month.spentSoFar;
  return (
    <>
      <Lead>
        This is {entries(count, 'expense', 'expenses')} in {entries(month.categories.length, 'category', 'categories')}, added together. {compared}.
        {comparison && comparison.spent > 0 && later > 0 && month.daysCounted > 0 && ` ${money(later)} dated after today is not compared.`}
      </Lead>
      <Columns>
        <Rows title="Where most of it went">
          {month.categories.slice(0, 4).map(({ category, amount, share, count: own }) => <Row key={category} label={category} note={`${Math.round(share * 100)}% · ${entries(own)}`} value={money(amount)} />)}
        </Rows>
        {comparison && changes.length > 0 && (
          <Rows title={`What changed since ${comparison.label}`}>
            {changes.map(({ category, now, before, change }) => (
              <Row key={category} label={category} note={`${money(before)} then, ${money(now)} now`} value={`${change > 0 ? '+' : '-'}${money(Math.abs(change))}`} tone={change > 0 ? 'text-warn' : 'text-accent'} />
            ))}
          </Rows>
        )}
      </Columns>
    </>
  );
}

function AverageDetail({ month, txns, selectedMonth }: DetailProps) {
  const money = useMoney();
  if (month.daysCounted === 0) return <Lead>This month has not started, so there is no average yet.</Lead>;
  if (month.spentSoFar === 0) return <Lead>You have spent nothing so far, so the average is zero.</Lead>;
  const counted = month.days.slice(0, month.daysCounted);
  const spending = counted.filter(({ amount }) => amount > 0);
  const free = month.daysCounted - spending.length;
  const largest = byAmount(txns.filter((txn) => txn.type.toLowerCase() === 'expense' && Number(txn.date.slice(8, 10)) <= month.daysCounted))[0];
  const later = month.spent - month.spentSoFar;
  return (
    <>
      <Lead>
        {money(month.spentSoFar)} spent ÷ {entries(month.daysCounted, 'day', 'days')} = {money(month.averagePerDay)} a day.
        {free > 0 && ` ${entries(free, 'day', 'days')} without spending ${free === 1 ? 'counts' : 'count'} too.`}
        {later > 0 && ` ${money(later)} dated after today is left out.`}
      </Lead>
      <Columns>
        <Rows title="Days that raise it most">
          {[...spending].sort((a, b) => b.amount - a.amount).slice(0, 4).map(({ day, amount }) => <Row key={day} label={`${day} ${monthName(selectedMonth, 'short')}`} value={money(amount)} />)}
        </Rows>
        {spending.length > 1 && (
          <Rows title="Without one large expense">
            <Row label={largest.note || largest.category} note="Your largest expense so far" value={money(toPaise(largest.amount))} />
            <Row label="Average without it" value={money(Math.round((month.spentSoFar - toPaise(largest.amount)) / month.daysCounted))} />
          </Rows>
        )}
      </Columns>
    </>
  );
}

function KeptDetail({ month, txns }: DetailProps) {
  const money = useMoney();
  const income = incomeByCategory(txns);
  return (
    <>
      <Lead>
        {money(month.earned)} income − {money(month.spent)} spent = {month.kept < 0 ? `${money(-month.kept)} overspent` : `${money(month.kept)} kept`}.
        {' '}Only income you entered for this month counts, not money saved before.
      </Lead>
      <Columns>
        <Rows title="Income">
          {income.length === 0 && <li className="py-2.5 text-sm text-muted">No income entered. If you were paid, add it to see the real result.</li>}
          {income.map(({ category, amount, count }) => <Row key={category} label={category} note={entries(count)} value={money(amount)} tone="text-income" />)}
        </Rows>
        {month.categories.length > 0 && (
          <Rows title="What took most of it">
            {month.categories.slice(0, 4).map(({ category, amount }) => (
              <Row key={category} label={category} note={month.earned > 0 ? `${Math.round(ratio(amount, month.earned) * 100)}% of your income` : undefined} value={money(amount)} />
            ))}
          </Rows>
        )}
      </Columns>
    </>
  );
}

function RiskDetail({ txns, budgets, selectedMonth }: DetailProps) {
  const money = useMoney();
  const active = budgets.filter((budget) => budget.active !== false);
  if (active.length === 0) return <Lead>You have no active budgets in this month. Add one to see here when it is nearly used up.</Lead>;
  const risky = budgetsAtRisk(active);
  const safe = active.filter((budget) => !risky.includes(budget)).sort((a, b) => budgetUse(b) - budgetUse(a));
  return (
    <>
      <Lead>
        {risky.length === 0 ? 'No budget has reached 80%, so none is at risk.' : 'A budget is listed here once 80% of it is used: little is left, even if you are not spending too fast.'}
      </Lead>
      {risky.length > 0 && (
        <ul className="mt-4 grid items-start gap-3 lg:grid-cols-2">
          {risky.map((budget) => {
            const spent = toPaise(budget.spent);
            const total = toPaise(budget.amount);
            const left: Paise = toPaise(budget.remaining);
            const pace = budgetPace(budget, todayISO(), txns);
            const covered = byAmount(txns.filter((txn) => coveredBy(budget, txn))).slice(0, 3);
            return (
              <li key={budget.id} className="rounded-lg border border-line bg-page p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="min-w-0 break-words text-base font-bold text-ink first-letter:uppercase">{budget.category}</h3>
                  {pace && <PaceBadge pace={pace} />}
                </div>
                <p className="mt-1 text-sm text-muted">
                  <strong className={left < 0 ? 'text-danger' : 'text-ink'}>{left < 0 ? `${money(-left)} over` : `${money(left)} left`}</strong> · {money(spent)} of {money(total)} · {Math.round(budgetUse(budget) * 100)}% used · {budget.period}
                </p>
                {pace && <p className="mt-3 text-sm leading-6 text-ink">{explainPace(pace, spent, total, `your ${budget.category} budget`, money)}</p>}
                {covered.length > 0 && <div className="mt-3 border-t border-line-soft pt-3"><Rows title={`Largest expenses in ${monthName(selectedMonth)}`}>{covered.map((txn) => <Row key={txn.id} label={txn.note || txn.category} note={`${Number(txn.date.slice(8, 10))} ${monthName(selectedMonth, 'short')}`} value={money(toPaise(txn.amount))} />)}</Rows></div>}
              </li>
            );
          })}
        </ul>
      )}
      {safe.length > 0 && (
        <p className="mt-4 text-sm text-muted">Not at risk: {safe.map((budget) => `${budget.category} (${Math.round(budgetUse(budget) * 100)}% used)`).join(', ')}.</p>
      )}
    </>
  );
}

const DETAILS = {
  spent: { title: 'What you spent', Body: SpentDetail, screen: 'transactions', action: 'See transactions' },
  average: { title: 'How the average is worked out', Body: AverageDetail, screen: 'transactions', action: 'See transactions' },
  kept: { title: 'Income compared with spending', Body: KeptDetail, screen: 'transactions', action: 'See transactions' },
  risk: { title: 'Budgets at risk', Body: RiskDetail, screen: 'budgets', action: 'Go to budgets' },
} as const;

/** The figures behind one card at the top of Insights. */
export default function InsightDetails({ detail, onOpen, ...data }: DetailProps & { detail: Detail; onOpen?: (screen: 'transactions' | 'budgets') => void }) {
  const { title, Body, screen, action } = DETAILS[detail];
  return (
    <section id="insight-details" aria-label={title} className="scroll-mt-4 rounded-xl border border-line-strong bg-panel p-5 md:p-6">
      <h2 className="mb-2 text-base font-bold text-ink">{title}</h2>
      <Body {...data} />
      {onOpen && <button type="button" onClick={() => onOpen(screen)} className={`mt-5 ${SECONDARY_BUTTON}`}>{action}</button>}
    </section>
  );
}
