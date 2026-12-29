import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { fetchAuthenticatedIdentity, fetchSecureDashboardData } from '../../services/api';
import { IdentityRequestError } from '../../services/identity';
import { authClientMock, syntheticSession as session } from '../../test/auth-fixtures';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', async original => ({
  ...await original<typeof import('../../services/api')>(),
  fetchAuthenticatedIdentity: vi.fn(), fetchSecureDashboardData: vi.fn(),
}));
vi.mock('../../pages/DashboardPage', () => ({ default: ({ accountBoard }: { accountBoard: ReactNode }) => <main>Verified dashboard{accountBoard}</main> }));
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
  vi.mocked(fetchAuthenticatedIdentity).mockResolvedValue({ user_id: session.user.id, email: null });
  vi.mocked(fetchSecureDashboardData).mockResolvedValue({ transactions: [], config: { currency: 'INR', budgets: {}, monthlyBudget: 0 } });
});
function mount(mock = authClientMock()) {
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  render(<App />);
  return mock;
}

it('completes callback navigation reactively without remounting the provider', async () => {
  window.history.replaceState(null, '', '/auth/callback');
  const mock = mount();
  await screen.findByText('Verified dashboard');
  expect(window.location.pathname).toBe('/');
  act(() => mock.emit('SIGNED_IN', { ...session }));
  expect(createSupabaseBrowserClient).toHaveBeenCalledTimes(1);
  expect(mock.client.auth.getSession).toHaveBeenCalledTimes(1);
  expect(mock.client.auth.onAuthStateChange).toHaveBeenCalledTimes(1);
  expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(1);
});

it('shows sign-in on a cold start without waiting for any backend request', async () => {
  mount(authClientMock(null));
  await screen.findByRole('button', { name: /continue with google/i });
  expect(fetchAuthenticatedIdentity).not.toHaveBeenCalled();
  expect(fetchSecureDashboardData).not.toHaveBeenCalled();
});

it('shows transient verification failure and retry without logging out', async () => {
  vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(new IdentityRequestError('unavailable', 'Synthetic service unavailable'));
  const mock = mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(/temporarily unavailable.*sign-in is preserved/i);
  expect(fetchSecureDashboardData).not.toHaveBeenCalled();
  await userEvent.setup().click(screen.getByRole('button', { name: /retry account verification/i }));
  await screen.findByText('Verified dashboard');
  expect(mock.client.auth.signOut).not.toHaveBeenCalled();
  expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
});

it('distinguishes invalid authentication without an automatic signout or redirect', async () => {
  vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(new IdentityRequestError('invalid-session', 'Synthetic invalid session'));
  const mock = mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(/your session could not be verified/i);
  expect(screen.queryByRole('button', { name: /retry account verification/i })).toBeNull();
  expect(fetchSecureDashboardData).not.toHaveBeenCalled();
  expect(mock.client.auth.signOut).not.toHaveBeenCalled();
});

it('keeps recovery separate and preserves the success screen after the terminal update', async () => {
  window.history.replaceState(null, '', '/auth/callback#type=recovery');
  const mock = mount();
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText(/^new password/i), 'synthetic-password-42');
  await user.type(screen.getByLabelText(/^confirm password/i), 'synthetic-password-42');
  expect(window.location.pathname).toBe('/auth/recovery');
  act(() => mock.emit('TOKEN_REFRESHED', { ...session }));
  await user.click(screen.getByRole('button', { name: /update password/i }));
  await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/password updated/i));
  expect(screen.queryByText('Verified dashboard')).toBeNull();
  expect(screen.queryByLabelText(/^new password/i)).toBeNull();
  expect(fetchSecureDashboardData).not.toHaveBeenCalled();
});

it('leaves the sign-up address once signed in, so signing out shows sign-in', async () => {
  window.history.replaceState(null, '', '/signup');
  mount();
  await screen.findByText('Verified dashboard');
  expect(window.location.pathname).toBe('/');
});
