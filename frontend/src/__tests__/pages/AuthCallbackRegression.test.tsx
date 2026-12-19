import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import AuthCallbackPage from '../../pages/AuthCallbackPage';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { fetchAuthenticatedIdentity } from '../../services/api';
import { authClientMock, syntheticSession as session } from '../../test/auth-fixtures';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/auth/callback');
  vi.mocked(fetchAuthenticatedIdentity).mockResolvedValue({ user_id: session.user.id, email: null });
});
function mount(mock = authClientMock()) {
  const navigate = vi.fn();
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  const view = render(<AuthProvider><AuthCallbackPage redirectTo={navigate} /></AuthProvider>);
  return { ...mock, navigate, ...view };
}

it('completes exactly once across rerenders and duplicate same-token events', async () => {
  const mock = mount();
  await waitFor(() => expect(mock.navigate).toHaveBeenCalledExactlyOnceWith('/'));
  act(() => { mock.emit('SIGNED_IN', { ...session }); mock.emit('TOKEN_REFRESHED', { ...session }); });
  mock.rerender(<AuthProvider><AuthCallbackPage redirectTo={mock.navigate} /></AuthProvider>);
  expect(mock.navigate).toHaveBeenCalledTimes(1);
});

it('terminates a callback without a session and returns to sign-in on demand', async () => {
  const mock = mount(authClientMock(null));
  expect(await screen.findByRole('alert')).toHaveTextContent(/missing, expired, rejected, or already used/);
  expect(mock.navigate).not.toHaveBeenCalled();
  await userEvent.setup().click(screen.getByRole('link', { name: /return to sign in/i }));
  expect(mock.navigate).toHaveBeenCalledExactlyOnceWith('/');
});

it.each(['expired', 'reused', 'rejected'])('does not accept an older stored session after a %s callback error', async reason => {
  const mock = authClientMock();
  mock.client.auth.initialize.mockResolvedValue({ error: new Error(`Synthetic ${reason} callback`) });
  const view = mount(mock);
  expect(await screen.findByRole('alert')).toHaveTextContent(`Synthetic ${reason} callback`);
  await act(async () => { mock.emit('INITIAL_SESSION', session); mock.emit('TOKEN_REFRESHED', session); });
  expect(view.navigate).not.toHaveBeenCalled();
});

it('rejects an expired session even if an SDK mock returns it', async () => {
  const view = mount(authClientMock({ ...session, expires_at: Math.floor(Date.now() / 1000) - 60 }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/expired/);
  expect(view.navigate).not.toHaveBeenCalled();
});

it.each(['', ' '])('rejects an unusable session token (%j)', async access_token => {
  const view = mount(authClientMock({ ...session, access_token }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be completed/);
  expect(view.navigate).not.toHaveBeenCalled();
});

it('rejects an unconsumed code with a missing verifier instead of accepting an older session', async () => {
  window.history.replaceState(null, '', '/auth/callback?code=synthetic-unconsumed');
  const view = mount();
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not be completed/);
  expect(view.navigate).not.toHaveBeenCalled();
});

it('routes a recovery callback only to the recovery page', async () => {
  window.history.replaceState(null, '', '/auth/callback#type=recovery');
  const view = mount();
  await waitFor(() => expect(view.navigate).toHaveBeenCalledExactlyOnceWith('/auth/recovery'));
});
