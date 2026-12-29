import FeedbackForm from '../../components/ui/FeedbackForm';
import { Card } from '../../components/ui/Card';
import LegalLinks from '../../components/ui/LegalLinks';
import BackButton from '../../components/ui/BackButton';
import ChoiceRow from '../../components/ui/ChoiceRow';
import NewBadge from '../../components/ui/NewBadge';
import ReleaseNotes from '../../components/ui/ReleaseNotes';
import type { NavIconName } from '../../components/ui/NavIcon';
import type { LegalDocument } from '../../legal/types';
import PrivacyFacts from '../../components/ui/PrivacyFacts';
import SupportForm from '../../components/ui/SupportForm';
import { isSupportConfigured } from '../../services/support';
import { APP_VERSION } from '../../utils/feedback';

const BASICS = [
  ['Transactions', 'Money you spent or received. Add one whenever it happens, with an amount, a category and a date.'],
  ['Categories', 'Groups such as Food or Rent. Add, rename or hide your own in Settings.'],
  ['Budgets', 'A spending limit for one category. Only expenses from the budget\'s start date onwards count.'],
  ['Net cash flow', 'Your income minus all your expenses this month. A minus sign means you spent more than you earned.'],
  ['Budget remaining', 'Your monthly budgets minus what you spent in those categories. It is a limit you set, not money in your account, so it can be positive while your cash flow is negative.'],
  ['Budget pace', 'Whether you would stay within your budget if you keep spending like this. It compares the share you used with the share of days that have passed.'],
  ['Insights', 'Where your money went this month, compared with the same days of last month.'],
] as const;

export type HelpTopic = 'support' | 'basics' | 'privacy' | 'copy' | 'whats-new';

interface HelpScreenProps {
  accountEmail?: string;
  /** The preview sends nothing and has nothing to export. */
  preview?: boolean;
  /** This version has unread release notes. */
  newRelease?: boolean;
  /** Without a topic the menu is shown. */
  topic?: HelpTopic;
  onOpen: (view: HelpTopic | LegalDocument) => void;
  onBack: () => void;
  onOpenData: () => void;
}

export default function HelpScreen({ accountEmail, preview = false, newRelease = false, topic, onOpen, onBack, onOpenData }: HelpScreenProps) {
  const supportOn = isSupportConfigured();
  const allTopics: { id: HelpTopic; icon: NavIconName; title: string; detail: string }[] = [
    { id: 'support', icon: 'message', title: supportOn ? 'Contact support' : 'Send feedback', detail: 'Report a problem, ask a question or suggest an idea' },
    { id: 'basics', icon: 'book', title: 'How Trakoria works', detail: 'Budgets, pace and cash flow in plain words' },
    { id: 'privacy', icon: 'eye', title: 'Your data and privacy', detail: 'Where your entries are and who can see them' },
    { id: 'copy', icon: 'data', title: 'Keep your own copy', detail: 'Export your entries once a week' },
    { id: 'whats-new', icon: 'sparkle', title: "What's new", detail: `Changes in ${APP_VERSION} and before` },
  ];
  const topics = allTopics.filter(({ id }) => !preview || (id !== 'support' && id !== 'copy'));
  return (
    <div className="max-w-4xl">
      <div hidden={topic !== undefined}>
        <div className="flex flex-col gap-4">
          <Card>
            <h2 className="text-xl font-black text-ink">How can we help?</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {topics.map(({ id, icon, title, detail }) => (
                <li key={id}><ChoiceRow icon={icon} title={title} detail={detail} badge={id === 'whats-new' && newRelease && <NewBadge />} onOpen={() => onOpen(id)} /></li>
              ))}
            </ul>
          </Card>
          <Card title="Policies"><LegalLinks onOpen={onOpen} /></Card>
          <p className="text-xs text-faint">Trakoria {APP_VERSION}</p>
        </div>
      </div>
      {topic && <div className="mb-2"><BackButton label="All help topics" onClick={onBack} /></div>}
      {topic === 'whats-new' && <ReleaseNotes />}
      {/* Hidden, not removed: a half-written request is still there after looking something up. */}
      <div hidden={topic !== 'support'}>
        {preview ? null : supportOn ? (
          <Card title="Contact support"><SupportForm accountEmail={accountEmail} /></Card>
        ) : (
          <Card title="Send feedback">
            <p className="mb-4 text-xs text-muted">Sending requests from inside the app is not available yet. Share or copy your message instead.</p>
            <FeedbackForm />
          </Card>
        )}
      </div>
      <div hidden={topic !== 'basics'}>
        <Card title="How Trakoria works">
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            {BASICS.map(([term, meaning]) => (
              <div key={term} className="rounded-lg border border-line bg-page p-4">
                <dt className="font-bold text-ink">{term}</dt>
                <dd className="mt-1 leading-6 text-muted">{meaning}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>
      <div hidden={topic !== 'privacy'}>
        <Card title="Your data and privacy"><div className="text-sm text-muted"><PrivacyFacts /></div></Card>
      </div>
      <div hidden={topic !== 'copy'}>
        {!preview && <Card title="Keep your own copy">
          <p className="text-sm leading-6 text-muted">Export your data once a week so you always have a copy. An export cannot be loaded back into Trakoria yet, but the CSV file opens in any spreadsheet.</p>
          <button type="button" onClick={onOpenData} className="mt-4 min-h-11 rounded-md border border-accent px-4 text-xs font-bold uppercase tracking-[0.12em] text-accent">Open exports</button>
        </Card>}
      </div>
    </div>
  );
}
