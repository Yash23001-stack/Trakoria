import FeedbackForm from '../../components/ui/FeedbackForm';
import { Card } from '../../components/ui/Card';
import PrivacyFacts from '../../components/ui/PrivacyFacts';
import SupportForm from '../../components/ui/SupportForm';
import { isSupportConfigured } from '../../services/support';
import { APP_VERSION } from '../../utils/feedback';

const BASICS = [
  ['Transactions', 'Money you spent or received. Add one whenever it happens, with an amount, a category and a date.'],
  ['Categories', 'Groups such as Food or Rent. Add, rename or hide your own in Settings.'],
  ['Budgets', 'A spending limit for one category. Only expenses from the budget\'s start date onwards count.'],
  ['Left to spend', 'Your monthly budgets minus what you spent in those categories. It is not your bank balance.'],
  ['On pace and over pace', 'Whether you would stay within your budget if you keep spending like this. It compares the share you used with the share of days that have passed.'],
  ['Insights', 'Where your money went this month, compared with the same days of last month.'],
] as const;

export default function HelpScreen({ accountEmail, onOpenData }: { accountEmail?: string; onOpenData: () => void }) {
  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="flex flex-col gap-4">
        {isSupportConfigured() ? (
          <Card title="Contact support"><SupportForm accountEmail={accountEmail} /></Card>
        ) : (
          <Card title="Send feedback">
            <p className="mb-4 text-xs text-[#A3A8B0]">Sending requests from inside the app is not available yet. Share or copy your message instead.</p>
            <FeedbackForm />
          </Card>
        )}
      </div>
      <div className="flex flex-col gap-4">
        <Card title="How Trakoria works">
          <dl className="flex flex-col gap-3 text-sm">
            {BASICS.map(([term, meaning]) => (
              <div key={term}>
                <dt className="font-bold text-[#ECEAE4]">{term}</dt>
                <dd className="mt-1 text-[#A3A8B0]">{meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
        <Card title="Keep your own copy">
          <p className="text-sm text-[#A3A8B0]">Trakoria is in beta. Export your data once a week so you always have a copy. An export cannot be loaded back into Trakoria yet, but the CSV file opens in any spreadsheet.</p>
          <button type="button" onClick={onOpenData} className="mt-4 min-h-11 rounded-md border border-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#4ADE80]">Open exports</button>
        </Card>
        <Card title="Your data and privacy"><div className="text-sm text-[#A3A8B0]"><PrivacyFacts /></div></Card>
        <p className="text-xs text-[#858B95]">App version {APP_VERSION}</p>
      </div>
    </div>
  );
}
