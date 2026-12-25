import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { useLayoutEffect } from 'react';
import type { Session } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import { useAuth } from '../../auth/useAuth';
import { fetchAuthenticatedIdentity } from '../../services/api';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { authClientMock, deferred, syntheticSession } from '../../test/auth-fixtures';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));

const accountA = { ...syntheticSession, user: { ...syntheticSession.user, email: 'a@example.test' } };
const accountB = {
  ...syntheticSession, access_token: 'synthetic-access-b', refresh_token: 'synthetic-refresh-b',
  user: { ...syntheticSession.user, id: '00000000-0000-4000-8000-000000000002', email: 'b@example.test' },
};
let latest: ReturnType<typeof useAuth>;
let mock: ReturnType<typeof authClientMock>;

function Probe() {
  const auth = useAuth();
  // Actions must come from the committed session, not a delayed passive effect.
  useLayoutEffect(() => { latest = auth; });
  return <>
    <output data-testid="session">{auth.loading ? 'restoring' : auth.user?.email ?? 'signed-out'}</output>
    <output data-testid="identity">{auth.backendIdentity?.email ?? 'no-identity'}</output>
    <output data-testid="error">{auth.error ?? 'no-error'}</output>
    <output data-testid="recovery">{String(auth.isPasswordRecovery)}</output>
  </>;
}

async function mount(initial: Session | null) {
  mock = authClientMock(initial);
  // The shared fixture has no signUp method; extend only this test's SDK mock.
  const signUp = vi.fn();
  Object.assign(mock.client.auth, { signUp });
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  render(<AuthProvider><Probe /></AuthProvider>);
  await waitFor(() => {
    expect(screen.getByTestId('session')).toHaveTextContent(initial?.user.email ?? 'signed-out');
    expect(latest.session).toBe(initial);
  });
  return signUp;
}

async function emitNewer(event: 'SIGNED_IN' | 'SIGNED_OUT') {
  act(() => mock.emit(event, event === 'SIGNED_IN' ? accountB : null));
  await waitFor(() => {
    expect(screen.getByTestId('session')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'signed-out');
    expect(screen.getByTestId('identity')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'no-identity');
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/');
  vi.mocked(fetchAuthenticatedIdentity).mockImplementation(async token => {
    const account = token === accountB.access_token ? accountB : accountA;
    return { user_id: account.user.id, email: account.user.email! };
  });
});

afterEach(() => {
  cleanup();
  expect(mock.listeners.size).toBe(0);
  expect(mock.unsubscribes.every(unsubscribe => unsubscribe.mock.calls.length === 1)).toBe(true);
  expect(fetch).not.toHaveBeenCalled();
});

describe('T-012 auth action account ownership (safe-state assertions)', () => {
  for (const action of ['signIn', 'signUp', 'updatePassword'] as const) {
    it.each(['SIGNED_IN', 'SIGNED_OUT'] as const)(`${action}: A SDK event, newer %s, then stale A action completion`, async event => {
      const signUp = await mount(action === 'updatePassword' ? accountA : null);
      const pending = deferred<{ data: { session: Session; user: Session['user'] }; error: null }>();
      const sdkAction = action === 'signIn' ? mock.client.auth.signInWithPassword
        : action === 'signUp' ? signUp : mock.client.auth.updateUser;
      sdkAction.mockReturnValue(pending.promise);
      let completion!: Promise<unknown>;
      act(() => {
        completion = action === 'updatePassword' ? latest.updatePassword('synthetic-password')
          : latest[action]('a@example.test', 'synthetic-password');
      });
      expect(sdkAction).toHaveBeenCalledOnce();
      // Supabase may emit its action event before the action promise returns.
      act(() => mock.emit(action === 'updatePassword' ? 'USER_UPDATED' : 'SIGNED_IN', accountA));
      await emitNewer(event);
      await act(async () => {
        pending.resolve({ data: { session: accountA, user: accountA.user }, error: null });
        await completion;
      });
      expect.soft(screen.getByTestId('session')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'signed-out');
      expect.soft(screen.getByTestId('identity')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'no-identity');
    });
  }

  it.each(['SIGNED_IN', 'SIGNED_OUT'] as const)('signIn: newer %s supersedes A returned result without an earlier A SDK event', async event => {
    await mount(null);
    const pending = deferred<{ data: { session: Session }; error: null }>();
    mock.client.auth.signInWithPassword.mockReturnValue(pending.promise);
    let completion!: Promise<unknown>;
    act(() => { completion = latest.signIn('a@example.test', 'synthetic-password'); });
    expect(mock.client.auth.signInWithPassword).toHaveBeenCalledOnce();
    await emitNewer(event);
    await act(async () => {
      pending.resolve({ data: { session: accountA }, error: null });
      await completion;
    });
    expect.soft(screen.getByTestId('session')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'signed-out');
    expect.soft(screen.getByTestId('identity')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'no-identity');
  });

  it('signOut: older A signout completion must preserve newer B sign-in', async () => {
    await mount(accountA);
    const pending = deferred<{ error: null }>();
    mock.client.auth.signOut.mockReturnValue(pending.promise);
    let completion!: Promise<unknown>;
    act(() => { completion = latest.signOut(); });
    act(() => mock.emit('SIGNED_OUT', null));
    await emitNewer('SIGNED_IN');
    await act(async () => { pending.resolve({ error: null }); await completion; });
    expect.soft(screen.getByTestId('session')).toHaveTextContent('b@example.test');
    expect.soft(screen.getByTestId('identity')).toHaveTextContent('b@example.test');
  });

  it('control: an unsuperseded action can establish A and verify A identity', async () => {
    await mount(null);
    mock.client.auth.signInWithPassword.mockImplementation(async () => {
      mock.emit('SIGNED_IN', accountA);
      return { data: { session: accountA }, error: null };
    });
    await act(async () => { await latest.signIn('a@example.test', 'synthetic-password'); });
    expect(screen.getByTestId('session')).toHaveTextContent('a@example.test');
    expect(screen.getByTestId('identity')).toHaveTextContent('a@example.test');
  });

  it('a newer pending action invalidates A before that action emits any event', async () => {
    await mount(null);
    const signIn = deferred<{ data: { session: Session }; error: null }>();
    const signOut = deferred<{ error: null }>();
    mock.client.auth.signInWithPassword.mockReturnValue(signIn.promise);
    mock.client.auth.signOut.mockReturnValue(signOut.promise);
    let first!: Promise<unknown>;
    let second!: Promise<unknown>;
    act(() => { first = latest.signIn('a@example.test', 'synthetic'); });
    act(() => { second = latest.signOut(); });
    await act(async () => { signIn.resolve({ data: { session: accountA }, error: null }); await first; });
    // Record failures without abandoning the still-pending signout promise.
    expect.soft(screen.getByTestId('session')).toHaveTextContent('signed-out');
    expect.soft(screen.getByTestId('identity')).toHaveTextContent('no-identity');
    await act(async () => { signOut.resolve({ error: null }); await second; });
    expect(screen.getByTestId('session')).toHaveTextContent('signed-out');
  });

  it('control: signup without an SDK event accepts its returned session', async () => {
    const signUp = await mount(null);
    signUp.mockResolvedValue({ data: { session: accountA }, error: null });
    await act(async () => { await latest.signUp('a@example.test', 'synthetic'); });
    expect(screen.getByTestId('session')).toHaveTextContent('a@example.test');
    expect(screen.getByTestId('identity')).toHaveTextContent('a@example.test');
  });

  for (const action of ['signUp', 'updatePassword'] as const) {
    it.each(['SIGNED_IN', 'SIGNED_OUT'] as const)(`${action}: newer %s supersedes the result without an earlier action SDK event`, async event => {
      const signUp = await mount(action === 'updatePassword' ? accountA : null);
      const pending = deferred<{ data: { session: Session; user: Session['user'] }; error: null }>();
      const sdkAction = action === 'signUp' ? signUp : mock.client.auth.updateUser;
      sdkAction.mockReturnValue(pending.promise);
      let completion!: Promise<unknown>;
      act(() => {
        completion = action === 'signUp' ? latest.signUp('a@example.test', 'synthetic')
          : latest.updatePassword('synthetic');
      });
      expect(sdkAction).toHaveBeenCalledOnce();
      await emitNewer(event);
      await act(async () => {
        pending.resolve({ data: { session: accountA, user: accountA.user }, error: null });
        await completion;
      });
      expect.soft(screen.getByTestId('session')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'signed-out');
      expect.soft(screen.getByTestId('identity')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'no-identity');
    });
  }

  for (const action of ['signIn', 'signUp', 'updatePassword', 'signOut'] as const) {
    it.each(['SIGNED_IN', 'SIGNED_OUT'] as const)(`${action}: stale SDK error cannot contaminate newer %s state`, async event => {
      const signUp = await mount(action === 'updatePassword' || action === 'signOut' ? accountA : null);
      const pending = deferred<{ data: { session: null; user: null }; error: Error }>();
      const sdkAction = action === 'signIn' ? mock.client.auth.signInWithPassword
        : action === 'signUp' ? signUp : action === 'updatePassword' ? mock.client.auth.updateUser : mock.client.auth.signOut;
      sdkAction.mockReturnValue(pending.promise);
      let settled!: Promise<unknown>;
      act(() => {
        const completion = action === 'signOut' ? latest.signOut()
          : action === 'updatePassword' ? latest.updatePassword('synthetic')
            : latest[action]('a@example.test', 'synthetic');
        // Attach the rejection handler before settlement. Whether obsolete errors
        // reject to the original caller is not prescribed by this state contract.
        settled = completion.then(() => undefined, () => undefined);
      });
      expect(sdkAction).toHaveBeenCalledOnce();
      await emitNewer(event);
      await act(async () => {
        pending.resolve({ data: { session: null, user: null }, error: new Error('Synthetic obsolete action failed') });
        await settled;
      });
      expect.soft(screen.getByTestId('error')).toHaveTextContent('no-error');
      expect.soft(screen.getByTestId('session')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'signed-out');
      expect.soft(screen.getByTestId('identity')).toHaveTextContent(event === 'SIGNED_IN' ? 'b@example.test' : 'no-identity');
    });
  }

  it('a successful recovery update stays terminal when its SDK event is followed by token refresh', async () => {
    await mount(accountA);
    act(() => mock.emit('PASSWORD_RECOVERY', accountA));
    expect(screen.getByTestId('recovery')).toHaveTextContent('true');
    const pending = deferred<{ data: { user: Session['user'] }; error: null }>();
    mock.client.auth.updateUser.mockReturnValue(pending.promise);
    let completion!: Promise<unknown>;
    act(() => { completion = latest.updatePassword('synthetic'); });
    const refreshedA = { ...accountA, access_token: 'synthetic-refreshed-A' };
    act(() => { mock.emit('USER_UPDATED', accountA); mock.emit('TOKEN_REFRESHED', refreshedA); });
    await act(async () => { pending.resolve({ data: { user: accountA.user }, error: null }); await completion; });
    expect(screen.getByTestId('session')).toHaveTextContent('a@example.test');
    expect.soft(screen.getByTestId('recovery')).toHaveTextContent('false');
    // Token values are synthetic; this checks that a captured old session is not restored.
    expect.soft(latest.session?.access_token).toBe(refreshedA.access_token);
    act(() => mock.emit('TOKEN_REFRESHED', refreshedA));
    expect(screen.getByTestId('recovery')).toHaveTextContent('false');
  });
});
