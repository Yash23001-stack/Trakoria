import type { Session } from '@supabase/supabase-js';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../App';
import { needsAgeConfirmation } from '../../auth/ageConfirmation';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { fetchAuthenticatedIdentity, fetchSecureDashboardData } from '../../services/api';
import { authClientMock, syntheticSession } from '../../test/auth-fixtures';

// QA-04. Synthetic accounts only.
vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', async (original) => ({
  ...await original<typeof import('../../services/api')>(),
  fetchAuthenticatedIdentity: vi.fn(), fetchSecureDashboardData: vi.fn(),
}));
vi.mock('../../pages/DashboardPage', () => ({ default: () => <main>Your dashboard</main> }));

const account = (created_at: string, user_metadata = {}): Session => ({
  ...syntheticSession, user: { ...syntheticSession.user, email: 'new@example.test', created_at, user_metadata },
});
const NEW = '2026-12-30T10:00:00Z';
const GOOGLE = { full_name: 'Synthetic Person', email_verified: true };

function mount(session: Session, path = '/') {
  window.history.replaceState(null, '', path);
  const mock = authClientMock(session);
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  render(<App />);
  return mock;
}
const question = () => screen.findByRole('heading', { name: 'Before you start' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(fetchAuthenticatedIdentity).mockResolvedValue({ user_id: syntheticSession.user.id, email: null });
  vi.mocked(fetchSecureDashboardData).mockResolvedValue({ transactions: [], config: { currency: 'INR', budgets: {}, monthlyBudget: 0 } });
});

describe('who is asked', () => {
  it.each([
    ['an existing account', '2026-12-28T23:59:59Z', GOOGLE, false],
    ['a new Google account', '2026-12-29T00:00:00Z', GOOGLE, true],
    ['a new account that came back later without answering', '2026-12-30T00:00:00Z', {}, true],
    ['a new account that has answered', NEW, { ...GOOGLE, age_18_confirmed_at: NEW }, false],
    ['an unreadable date', '', {}, true],
  ])('%s', (_name, created_at, user_metadata, asked) => {
    expect(needsAgeConfirmation({ created_at, user_metadata })).toBe(asked);
  });
});

describe('a new account from Google', () => {
  it.each(['/', '/auth/callback', '/signup'])('sees and requests nothing before the answer, starting at %s', async (path) => {
    const { client } = mount(account(NEW, GOOGLE), path);
    await question();
    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 18/i);
    expect(client.auth.updateUser).not.toHaveBeenCalled();
    expect(screen.queryByText('Your dashboard')).not.toBeInTheDocument();
    expect(fetchSecureDashboardData).not.toHaveBeenCalled();
  });

  it('is let in after the answer is saved with the account', async () => {
    const { client, emit } = mount(account(NEW, GOOGLE));
    client.auth.updateUser.mockImplementation((async ({ data }: { data: object }) => {
      const saved = account(NEW, { ...GOOGLE, ...data });
      emit('USER_UPDATED', saved);
      return { data: { user: saved.user }, error: null };
    }) as never);
    await question();
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox', { name: 'I confirm that I am at least 18 years old.' }));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByText('Your dashboard')).toBeInTheDocument();
    expect(client.auth.updateUser).toHaveBeenCalledExactlyOnceWith({ data: { age_18_confirmed_at: expect.stringMatching(/^\d{4}-/) } });
  });

  it('stays out when saving fails, and can log out', async () => {
    const { client } = mount(account(NEW, GOOGLE));
    client.auth.updateUser.mockResolvedValue({ data: { user: null }, error: new Error('synthetic') } as never);
    await question();
    const user = userEvent.setup();
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/could not save your answer/i);
    expect(fetchSecureDashboardData).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('button', { name: /continue with google/i })).toBeInTheDocument();
  });
});

it.each([
  ['an existing account', account('2026-11-01T00:00:00Z', GOOGLE)],
  ['an account that has answered', account(NEW, { ...GOOGLE, age_18_confirmed_at: NEW })],
])('%s signs in without a question', async (_name, session) => {
  mount(session);
  expect(await screen.findByText('Your dashboard')).toBeInTheDocument();
  await waitFor(() => expect(fetchSecureDashboardData).toHaveBeenCalled());
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});
