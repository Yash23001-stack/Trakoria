import { FormEvent, useState } from 'react';
import { Card } from '../../components/ui/Card';
import LegalLinks from '../../components/ui/LegalLinks';
import type { LegalDocument } from '../../legal/types';
import PrivacyFacts from '../../components/ui/PrivacyFacts';
import { CURRENCIES, useMoney, type MoneyFormat } from '../../utils/moneyFormat';
import CategorySettings from './CategorySettings';
import { passwordFeedback, passwordMismatch } from '../../utils/password';

const SECTIONS = [
  { id: 'account', label: 'Account' },
  { id: 'password', label: 'Password' },
  { id: 'categories', label: 'Categories' },
  { id: 'format', label: 'Currency & format' },
  { id: 'privacy', label: 'Your data & privacy' },
  { id: 'session', label: 'Session' },
] as const;
type Section = (typeof SECTIONS)[number]['id'];

const FIELD = 'mt-2 h-11 w-full rounded-md border border-[#353A42] bg-black px-3 text-sm normal-case tracking-normal text-white';
const LABEL = 'text-[10px] uppercase tracking-[0.14em] text-[#A3A8B0]';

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
      <div className="text-xs text-[#A3A8B0] md:col-span-2">Password strength: {feedback.label}. {feedback.message}</div>
      {mismatch && <div role="alert" className="text-xs text-[#FF7A6B] md:col-span-2">{mismatch}</div>}
      {error && <div role="alert" className="text-xs text-[#FF7A6B] md:col-span-2">{error}</div>}
      {message && <div role="status" className="text-xs text-[#4ADE80] md:col-span-2">{message}</div>}
      <div className="flex justify-between gap-3 md:col-span-2">
        <button type="button" onClick={() => setShow((value) => !value)} className="h-11 rounded-md border border-[#353A42] px-4 text-xs uppercase tracking-[0.12em] text-[#A3A8B0]">{show ? 'Hide' : 'Show'}</button>
        <button disabled={!canSubmit} className="h-11 rounded-md bg-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#06130A] disabled:opacity-40">Update password</button>
      </div>
    </form>
  );
}

function FormatForm({ format, onChange }: { format: MoneyFormat; onChange: (format: MoneyFormat) => void }) {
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
        <label className="flex min-h-11 items-center gap-3 text-xs text-[#A3A8B0]">
          <input type="checkbox" checked={format.decimals} onChange={(e) => onChange({ ...format, decimals: e.target.checked })} className="h-4 w-4 accent-[#4ADE80]" /> Always show paise / cents
        </label>
      </div>
      <p className="mt-4 rounded-md border border-[#353A42] bg-black p-4 text-sm text-[#ECEAE4]">Preview: {money(123456789)}</p>
      <p className="mt-3 text-xs text-[#A3A8B0]">Used on every screen and remembered on this device.</p>
      {format.currency !== '₹' && <p className="mt-2 text-xs text-[#F2B544]">Only the symbol changes. Amounts you already saved are not converted.</p>}
    </>
  );
}

export default function SettingsScreen({ email, onLogout, onChangePassword, format, onFormatChange, onOpen, onDocument }: {
  email?: string;
  onLogout: () => void;
  onChangePassword: (password: string) => Promise<void>;
  format: MoneyFormat;
  onFormatChange: (format: MoneyFormat) => void;
  onOpen: (screen: 'data' | 'help') => void;
  onDocument: (page: LegalDocument) => void;
}) {
  const [section, setSection] = useState<Section>('account');
  return (
    <div className="grid items-start gap-4 xl:grid-cols-[220px_minmax(0,1fr)]">
      <nav aria-label="Settings sections" className="grid grid-cols-2 gap-1 rounded-xl border border-[#252930] bg-[#111317] p-2 sm:grid-cols-3 xl:grid-cols-1">
        {SECTIONS.map(({ id, label }) => (
          <button
            key={id} type="button" onClick={() => setSection(id)} aria-current={section === id ? 'true' : undefined}
            className={`min-h-11 rounded-md px-3 text-left text-[11px] uppercase tracking-[0.12em] transition-colors ${section === id ? 'bg-[#1F232A] font-bold text-[#ECEAE4]' : 'text-[#A3A8B0] hover:bg-[#1A1D22] hover:text-white'}`}
          >
            {label}
          </button>
        ))}
      </nav>
      {/* Hidden, not removed, so a half-typed password survives a look at another section. */}
      <div hidden={section !== 'account'}>
        <Card title="Account">
          <label className={LABEL}>Email<input readOnly value={email || ''} className={FIELD} /></label>
          <p className="mt-3 text-xs text-[#A3A8B0]">This is the address you sign in with.</p>
        </Card>
      </div>
      <div hidden={section !== 'password'}><Card title="Change password"><PasswordForm onChangePassword={onChangePassword} /></Card></div>
      <div hidden={section !== 'categories'}><Card title="Categories"><CategorySettings /></Card></div>
      <div hidden={section !== 'format'}><Card title="Currency & format"><FormatForm format={format} onChange={onFormatChange} /></Card></div>
      <div hidden={section !== 'privacy'}>
        <Card title="Your data & privacy">
          <div className="text-sm text-[#A3A8B0]"><PrivacyFacts /></div>
          <div className="mt-5"><LegalLinks onOpen={onDocument} /></div>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" onClick={() => onOpen('help')} className="min-h-11 rounded-md border border-[#4ADE80] px-4 text-xs font-bold uppercase tracking-[0.12em] text-[#4ADE80]">Contact support</button>
            <button type="button" onClick={() => onOpen('data')} className="min-h-11 rounded-md border border-[#353A42] px-4 text-xs uppercase tracking-[0.12em] text-[#A3A8B0] hover:text-white">Get a copy of your data</button>
          </div>
        </Card>
      </div>
      <div hidden={section !== 'session'}>
        <Card title="Session">
          <p className="text-sm text-[#A3A8B0]">Logging out ends your session on this device. Your data stays in your account.</p>
          <button type="button" onClick={onLogout} className="mt-4 h-11 rounded-md bg-[#FF7A6B] px-4 text-xs font-bold uppercase tracking-[0.12em] text-black">Log out</button>
        </Card>
      </div>
    </div>
  );
}
