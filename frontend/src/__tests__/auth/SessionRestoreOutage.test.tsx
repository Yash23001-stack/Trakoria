// T-013 Phase 1: a Supabase outage while restoring a session is not an expired session.
import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import { useAuth } from '../../auth/useAuth';
import { fetchAuthenticatedIdentity } from '../../services/api';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { authClientMock, syntheticSession } from '../../test/auth-fixtures';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));

function Probe() {
  const { error, loading, session } = useAuth();
  return <><output data-testid="error">{error ?? 'none'}</output><output data-testid="session">{loading ? 'loading' : session ? 'signed-in' : 'none'}</output></>;
}
beforeEach(() => { vi.mocked(fetchAuthenticatedIdentity).mockResolvedValue({ user_id: syntheticSession.user.id, email: null }); });

it('says the service is unreachable, keeps the sign-in, and recovers when the SDK refreshes', async () => {
  const mock = authClientMock();
  mock.client.auth.getSession.mockResolvedValue({ data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) });
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  render(<AuthProvider><Probe /></AuthProvider>);
  expect(await screen.findByText(/can't reach the sign-in service.*still saved/i)).toBeInTheDocument();
  expect(screen.getByTestId('error')).not.toHaveTextContent(/expired|sign in again|failed to fetch/i);
  expect(mock.client.auth.signOut).not.toHaveBeenCalled();
  await act(async () => { mock.emit('TOKEN_REFRESHED', syntheticSession); });
  expect(screen.getByTestId('session')).toHaveTextContent('signed-in');
  expect(screen.getByTestId('error')).toHaveTextContent('none');
});
