import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import packageText from '../../../package.json?raw';
import App from '../../App';
import AuthPanel from '../../components/auth/AuthPanel';
import DashboardPage from '../../pages/DashboardPage';
import { RELEASES } from '../../releases/releases';
import * as supabase from '../../services/supabase';
import { APP_VERSION } from '../../utils/feedback';

vi.mock('../../auth/useAuth', () => ({ useAuth: () => ({ error: null, loading: false }) }));
const SEEN = 'trakoria_seen_version';
const { version } = JSON.parse(packageText) as { version: string };

function dashboard() {
  const done = vi.fn().mockResolvedValue(undefined);
  return render(<DashboardPage accountBoard={null} accountEmail="synthetic@example.test" txns={[]}
    config={{ currency: '₹', monthlyBudget: '0.00', budgets: {} }} financialError={null} identityVerified toast={null}
    onLogout={vi.fn()} onNotify={vi.fn()} onAddTransaction={done} onUpdateTransaction={done} onDeleteTransaction={done}
    onRetryLoad={vi.fn()} onAddBudget={done} onEditBudget={done} onDeleteBudget={done} onChangePassword={done} />);
}
const menu = () => within(screen.getByRole('navigation', { name: /^primary$/i }));

beforeEach(() => localStorage.clear());
afterEach(() => { localStorage.clear(); window.history.replaceState(null, '', '/'); vi.restoreAllMocks(); });

describe('release history', () => {
  it('starts with the version in package.json', () => {
    expect(RELEASES[0].version).toBe(version);
  });
  it('is in reverse order, without duplicates', () => {
    const dates = RELEASES.map(({ date }) => date);
    expect(dates.slice(1).every(Boolean), 'only the newest release may be unreleased').toBe(true);
    const known = dates.filter((date): date is string => Boolean(date));
    for (const date of known) expect(new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(date);
    expect(known).toEqual([...new Set(known)].sort().reverse());
    const versions = RELEASES.map(({ version: number }) => number);
    for (const number of versions) expect(number).toMatch(/^\d+\.\d+\.\d+$/);
    expect(new Set(versions).size).toBe(versions.length);
    expect(versions).toEqual([...versions].sort((a, b) => b.localeCompare(a, 'en', { numeric: true })));
    const changes = RELEASES.flatMap((release) => [...release.new, ...release.improved, ...release.fixed]);
    expect(new Set(changes).size).toBe(changes.length);
  });
  it('lists changes, not plans', () => {
    for (const release of RELEASES) {
      const changes = [...release.new, ...release.improved, ...release.fixed];
      expect(changes.length).toBeGreaterThan(0);
      for (const change of changes) expect(change).not.toMatch(/\b(soon|(?:is|are) planned|upcoming|coming|will be added|BUG-\d+|T-\d+)\b/i);
    }
  });
});

describe("What's new", () => {
  it('has its own address, without an account or the sign-in service', () => {
    const client = vi.spyOn(supabase, 'createSupabaseBrowserClient');
    window.history.replaceState(null, '', '/whats-new/');
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: "What's new" })).toHaveFocus();
    expect(screen.getByText(new RegExp(`you are using trakoria ${APP_VERSION.replaceAll('.', '\\.')}`, 'i'))).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(RELEASES.length);
    const [newest] = screen.getAllByRole('article');
    expect(within(newest).getByRole('heading', { level: 2, name: `v${version}` })).toBeInTheDocument();
    expect(within(newest).getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual(
      [['New', RELEASES[0].new], ['Improved', RELEASES[0].improved], ['Fixed', RELEASES[0].fixed]].filter(([, changes]) => changes.length > 0).map(([label]) => label),
    );
    expect(client).not.toHaveBeenCalled();
  });

  it('shows a release day only once it is known, and no label instead', () => {
    window.history.replaceState(null, '', '/whats-new');
    render(<App />);
    const [newest] = screen.getAllByRole('article');
    expect(within(newest).queryAllByText(/^released /i)).toHaveLength(RELEASES[0].date === null ? 0 : 1);
    expect(screen.queryByText(/not released yet|prepared for the next release/i)).not.toBeInTheDocument();
  });

  it('opens from Help, and Back returns there', async () => {
    dashboard();
    fireEvent.click(menu().getByRole('button', { name: 'Help & feedback' }));
    fireEvent.click(screen.getByRole('button', { name: /what's new/i }));
    expect(screen.getByRole('heading', { level: 1, name: "What's new" })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /all help topics/i }));
    await waitFor(() => expect(screen.getByText(/how can we help/i)).toBeVisible());
  });

  it('opens from the sign-in page and keeps what was typed', async () => {
    render(<AuthPanel />);
    fireEvent.change(screen.getByLabelText(/^email/i), { target: { value: 'half@typed' } });
    fireEvent.click(screen.getByRole('link', { name: "What's new" }));
    expect(screen.getByRole('heading', { level: 1, name: "What's new" })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }));
    expect(await screen.findByLabelText(/^email/i)).toHaveValue('half@typed');
  });
});

describe('the mark for a new version', () => {
  it('is not shown on the first visit', () => {
    const view = dashboard();
    expect(menu().getByRole('button', { name: 'Help & feedback' })).toBeInTheDocument();
    expect(localStorage.getItem(SEEN)).toBe(APP_VERSION);
    view.unmount();
  });
  it('shows after the version changed, until the notes are opened', () => {
    localStorage.setItem(SEEN, 'v0.0.1');
    const view = dashboard();
    expect(screen.getByRole('button', { name: 'Open More, new version' })).toBeInTheDocument();
    fireEvent.click(menu().getByRole('button', { name: /help & feedback ?new/i }));
    fireEvent.click(screen.getByRole('button', { name: /what's new ?new/i }));
    expect(menu().getByRole('button', { name: 'Help & feedback' })).toBeInTheDocument();
    view.unmount();
    dashboard();
    expect(screen.getByRole('button', { name: 'Open More' })).toBeInTheDocument();
  });
  it('is left out when storage is denied', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
    dashboard();
    expect(screen.getByRole('button', { name: 'Open More' })).toBeInTheDocument();
  });
});

describe('the way in for new visitors', () => {
  it('offers sign in, sign up and the preview', () => {
    render(<AuthPanel />);
    expect(screen.getByRole('tab', { name: 'Sign In' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Sign Up' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /explore trakoria/i })).toHaveAttribute('href', '/preview');
  });
  it('opens the sign-up form at /signup, with the age question', () => {
    window.history.replaceState(null, '', '/signup');
    render(<AuthPanel />);
    expect(screen.getByRole('tab', { name: 'Sign Up' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('checkbox', { name: /at least 18/i })).not.toBeChecked();
  });
});
