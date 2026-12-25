// BUG-033: renewing the access token replaced the dashboard, so the user lost their
// screen, filters and any half-typed entry. Whole app, synthetic Supabase and API.
import type { Session } from '@supabase/supabase-js';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { authClientMock, deferred, syntheticSession } from '../../test/auth-fixtures';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));

// Each test starts the whole app, which is slow while other test files run beside it.
vi.setConfig({ testTimeout: 15_000 });

const A = syntheticSession;
const renewedA = { ...A, access_token: 'synthetic-renewed' } as Session;
const B = { ...A, access_token: 'synthetic-b', user: { ...A.user, id: '00000000-0000-4000-8000-00000000000b' } } as Session;
const userOf: Record<string, string> = { [A.access_token]: A.user.id, 'synthetic-renewed': A.user.id, 'synthetic-b': B.user.id };

let identityChecks: string[];
let checkIdentity: (token: string) => Promise<number>;
let dataStatus: number;
let writeGate: Promise<unknown> | null;
let extraNote: string | null;

const today = new Date().toLocaleDateString('en-CA');
const reply = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: async () => body });
const row = (note: string) => ({ id: note, date: today, category: 'food', amount: '10.00', note, type: 'expense' });

beforeEach(() => {
  window.history.replaceState(null, '', '/');
  identityChecks = []; checkIdentity = async () => 200; dataStatus = 200; writeGate = null; extraNote = null;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { method?: string; headers: Record<string, string> }) => {
    const token = init.headers.Authorization.replace('Bearer ', '');
    if (url.includes('/auth/me')) {
      identityChecks.push(token);
      const status = await checkIdentity(token);
      return reply(status, status === 200 ? { user_id: userOf[token], email: null } : { detail: 'Token is invalid.' });
    }
    if (init.method === 'POST') { await writeGate; extraNote = 'Saved late'; return reply(200, { created: true }); }
    const notes = [userOf[token] === A.user.id ? 'Lunch of A' : 'Lunch of B', ...(extraNote ? [extraNote] : [])];
    return reply(dataStatus, { transactions: notes.map(row), config: { currency: '₹', monthlyBudget: '0.00', budgets: {}, budgetItems: [] } });
  }));
});

async function signedIn() {
  const mock = authClientMock(A);
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  render(<App />);
  const user = userEvent.setup();
  // The first render of the whole app is slow while other test files run beside it.
  await user.click((await screen.findAllByRole('button', { name: /transactions/i }, { timeout: 4_000 }))[0]);
  await screen.findByText('Lunch of A');
  return { mock, user };
}
const openForm = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getAllByRole('button', { name: /^add/i })[0]);
const note = () => screen.getByPlaceholderText(/dinner/i);
const accountCheck = () => screen.queryByText(/checking account access|could not be verified|waking up the server/i);

describe('renewal for the same user', () => {
  it('keeps the screen, the search, the figures and a half-typed entry while the new token is checked', async () => {
    const { mock, user } = await signedIn();
    await user.type(screen.getByPlaceholderText(/search/i), 'lunch');
    await openForm(user);
    await user.type(note(), 'half typed');
    const pending = deferred<number>();
    checkIdentity = () => pending.promise;

    await act(async () => { mock.emit('TOKEN_REFRESHED', renewedA); });
    expect(identityChecks).toEqual([A.access_token, 'synthetic-renewed']); // still checked
    expect(accountCheck()).toBeNull();
    expect(note()).toHaveValue('half typed');
    expect(screen.getByText('Lunch of A')).toBeInTheDocument();

    await act(async () => { pending.resolve(200); });
    expect(note()).toHaveValue('half typed');
    expect(screen.getByPlaceholderText(/search/i)).toHaveValue('lunch');
  });

  it('keeps everything, marked out of date, when the API is failing at that moment', async () => {
    const { mock } = await signedIn();
    checkIdentity = async () => 500;
    dataStatus = 500;
    await act(async () => { mock.emit('TOKEN_REFRESHED', renewedA); });
    expect(await screen.findByRole('alert')).toHaveTextContent(/may be out of date/i);
    expect(screen.getByText('Lunch of A')).toBeInTheDocument();
    expect(accountCheck()).toBeNull();
  });

  it('shows an entry whose save finished after the renewal', async () => {
    const { mock, user } = await signedIn();
    const gate = deferred<void>();
    writeGate = gate.promise;
    await openForm(user);
    await user.type(screen.getByRole('spinbutton'), '10');
    await user.click(screen.getByRole('button', { name: /save entry/i }));
    await act(async () => { mock.emit('TOKEN_REFRESHED', renewedA); });
    await act(async () => { gate.resolve(); });
    expect(await screen.findByText('Saved late')).toBeInTheDocument();
  });
});

describe('what a renewal must never carry over', () => {
  it('a rejected new token removes the dashboard and its figures', async () => {
    const { mock } = await signedIn();
    checkIdentity = async () => 401;
    await act(async () => { mock.emit('TOKEN_REFRESHED', renewedA); });
    expect(await screen.findByText(/your session could not be verified/i)).toBeInTheDocument();
    expect(screen.queryByText('Lunch of A')).not.toBeInTheDocument();
  });

  it('another user starts from nothing until verified', async () => {
    const { mock } = await signedIn();
    const pending = deferred<number>();
    checkIdentity = () => pending.promise;
    await act(async () => { mock.emit('SIGNED_IN', B); });
    expect(screen.queryByText('Lunch of A')).not.toBeInTheDocument();
    expect(accountCheck()).not.toBeNull();
    await act(async () => { pending.resolve(200); });
    await userEvent.setup().click((await screen.findAllByRole('button', { name: /transactions/i }))[0]);
    expect(await screen.findByText('Lunch of B')).toBeInTheDocument();
    expect(screen.queryByText('Lunch of A')).not.toBeInTheDocument();
  });

  it('signing out and in again as the same user is checked from the start', async () => {
    const { mock } = await signedIn();
    await act(async () => { mock.emit('SIGNED_OUT', null); });
    expect(screen.queryByText('Lunch of A')).not.toBeInTheDocument();
    checkIdentity = () => new Promise(() => {});
    await act(async () => { mock.emit('SIGNED_IN', renewedA); });
    await waitFor(() => expect(accountCheck()).not.toBeNull());
    expect(screen.queryByText('Lunch of A')).not.toBeInTheDocument();
  });
});
