import { FormEvent, useState } from 'react';
import { Card } from '../../components/ui/Card';
import LegalLinks from '../../components/ui/LegalLinks';
import type { LegalDocument } from '../../legal/types';
import PrivacyFacts from '../../components/ui/PrivacyFacts';
import { CURRENCIES, useMoney, type MoneyFormat } from '../../utils/moneyFormat';
import AppearanceSettings from './AppearanceSettings';
import CategorySettings from './CategorySettings';
import { passwordFeedback, passwordMismatch } from '../../utils/password';

const SECTIONS = [
  { id: 'account', label: 'Account' },
  { id: 'password', label: 'Password' },
  { id: 'categories', label: 'Categories' },
  { id: 'appearance', label: 'Appearance' },
  { id: 'format', label: 'Currency & format' },
  { id: 'privacy', label: 'Your data & privacy' },
  { id: 'session', label: 'Session' },
] as const;
type Section = (typeof SECTIONS)[number]['id'];
/** The rest needs an account. */
const PREVIEW_SECTIONS: readonly Section[] = ['appearance', 'format'];

const FIELD = 'mt-2 h-11 w-full rounded-md border border-line-strong bg-field px-3 text-sm normal-case tracking-normal text-bright';
const LABEL = 'text-[10px] uppercase tracking-[0.14em] text-muted';

function PasswordForm({ onChangePassword }: { onChangePassword: (password: string) => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [show, setShow] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const feedback = passwordFeedback(password);
  const mismatch = passwordMismatch(password, confirmation);
  const canSubmit = feedback.isValid && !mismatch && confirmation.length > 0;
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit) return;
    setMessage('');
    setError('');
    try {
      await onChangePassword(password);
      setPassword('');
      setConfirmation('');
      setMessage('Password updated.');
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : 'Unable to update password.');
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-4 md:grid-cols-2" noValidate>
      <label className={LABEL}>New password<input type={show ? 'text' : 'password'} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={FIELD} /></label>
      <label className={LABEL}>Confirm new password<input type={show ? 'text' : 'password'} autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} className={FIELD} /></label>
      <div className="text-xs text-muted md:col-span-2">Password strength: {feedback.label}. {feedback.message}</div>
      {mismatch && <div role="alert" className="text-xs text-danger md:col-span-2">{mismatch}</div>}
      {error && <div role="alert" className="text-xs text-danger md:col-span-2">{error}</div>}
      {message && <div role="status" className="text-xs text-accent md:col-span-2">{message}</div>}
      <div className="flex justify-between gap-3 md:col-span-2">
        <button type="button" onClick={() => setShow((value) => !value)} className="h-11 rounded-md border border-line-strong px-4 text-xs uppercase tracking-[0.12em] text-muted">{show ? 'Hide' : 'Show'}</button>
        <button disabled={!canSubmit} className="h-11 rounded-md bg-accent px-4 text-xs font-bold uppercase tracking-[0.12em] text-on-accent disabled:opacity-40">Update password</button>
      </div>
    </form>
  );
}

function FormatForm({ format, preview, onChange }: { format: MoneyFormat; preview: boolean; onChange: (format: MoneyFormat) => void }) {
  const money = useMoney();
  return (
    <>
      <div className="grid gap-4 md:grid-cols-2">
        <label className={LABEL}>Currency symbol
          <select value={format.currency} onChange={(e) => onChange({ ...format, currency: e.target.value })} className={FIELD}>
            {CURRENCIES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className={LABEL}>Number grouping
          <select value={format.grouping} onChange={(e) => onChange({ ...format, grouping: e.target.value === 'international' ? 'international' : 'indian' })} className={FIELD}>
            <option value="indian">Indian (12,34,567)</option><option value="international">International (1,234,567)</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-3 text-xs text-muted">
          <input type="checkbox" checked={format.decimals} onChange={(e) => onChange({ ...format, decimals: e.target.checked })} className="h-4 w-4 accent-accent" /> Always show paise / cents
        </label>
      </div>
      <p className="mt-4 rounded-md border border-line-strong bg-field p-4 text-sm text-ink">Preview: {money(123456789)}</p>
      <p className="mt-3 text-xs text-muted">{preview ? 'Used on every screen of this preview.' : 'Used on every screen and remembered on this device.'}</p>
      {format.currency !== '₹' && <p className="mt-2 text-xs text-warn">Only the symbol changes. Amounts you already saved are not converted.</p>}
    </>
  );
}

export default function SettingsScreen({ preview = false, email, onLogout, onChangePassword, format, onFormatChange, onOpen, onDocument }: {
  preview?: boolean;
  email?: string;
  onLogout: () => void;
  onChangePassword: (password: string) => Promise<void>;
  format: MoneyFormat;
  onFormatChange: (format: MoneyFormat) => void;
  onOpen: (screen: 'data' | 'help') => void;
  onDocument: (page: LegalDocument) => void;
}) {
  const [section, setSection] = useState<Section>(preview ? 'appearance' : 'account');
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 rounded-xl border border-line bg-panel p-2 sm:grid-cols-3 xl:grid-cols-1">
        {SECTIONS.filter(({ id }) => !preview || PREVIEW_SECTIONS.includes(id)).map(({ id, label }) => (
          <button
            key={id} type="button" onClick={() => setSection(id)} aria-current={section === id ? 'true' : undefined}
            className={`min-h-11 rounded-md px-3 text-left text-[11px] uppercase tracking-[0.12em] transition-colors ${section === id ? 'bg-track font-bold text-ink' : 'text-muted hover:bg-raised hover:text-bright'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      <div hidden={section !== 'appearance'}><Card title="Appearance"><AppearanceSettings /></Card></div>
      <div hidden={section !== 'format'}><Card title="Currency & format"><FormatForm format={format} preview={preview} onChange={onFormatChange} /></Card></div>
      {/* Hidden, not removed, so a half-typed password survives a look at another section. */}
      {!preview && (
      <>
      <div hidden={section !== 'account'}>
        <Card title="Account">
          <label className={LABEL}>Email<input readOnly value={email || ''} className={FIELD} /></label>
          <p className="mt-3 text-xs text-muted">This is the address you sign in with.</p>
        </Card>
      </div>
      <div hidden={section !== 'password'}><Card title="Change password"><PasswordForm onChangePassword={onChangePassword} /></Card></div>
      <div hidden={section !== 'categories'}><Card title="Categories"><CategorySettings /></Card></div>
      <div hidden={section !== 'privacy'}>
        <Card title="Your data & privacy">
          <div className="text-sm text-muted"><PrivacyFacts /></div>
          <div className="mt-5"><LegalLinks onOpen={onDocument} /></div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => onOpen('help')} className="min-h-11 rounded-md border border-accent px-4 text-xs font-bold uppercase tracking-[0.12em] text-accent">Contact support</button>
            <button type="button" onClick={() => onOpen('data')} className="min-h-11 rounded-md border border-line-strong px-4 text-xs uppercase tracking-[0.12em] text-muted hover:text-bright">Get a copy of your data</button>
          </div>
        </Card>
      </div>
      <div hidden={section !== 'session'}>
        <Card title="Session">
          <p className="text-sm text-muted">Logging out ends your session on this device. Your data stays in your account.</p>
          <button type="button" onClick={onLogout} className="mt-4 h-11 rounded-md bg-danger px-4 text-xs font-bold uppercase tracking-[0.12em] text-on-bright">Log out</button>
        </Card>
      </div>
      </>
      )}
    </div>
  );
}
