import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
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
const refreshedA = { ...accountA, access_token: 'synthetic-refreshed-a' };
const accountB = { ...syntheticSession, access_token: 'synthetic-b',
  user: { ...syntheticSession.user, id: '00000000-0000-4000-8000-000000000002', email: 'b@example.test' } };
type UpdateResult = { data: { user: Session['user'] | null }; error: Error | null };

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/');
  vi.mocked(fetchAuthenticatedIdentity).mockResolvedValue({ user_id: accountA.user.id, email: null });
});
afterEach(() => { cleanup(); expect(fetch).not.toHaveBeenCalled(); });

async function setup() {
  const mock = authClientMock(accountA);
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  act(() => mock.emit('PASSWORD_RECOVERY', accountA));
  const start = () => {
    const pending = deferred<UpdateResult>();
    mock.client.auth.updateUser.mockReturnValueOnce(pending.promise);
    let completion!: Promise<void>;
    act(() => { completion = hook.result.current.updatePassword('synthetic-password'); });
    return { pending, completion };
  };
  const updateAndRefresh = () => act(() => {
    mock.emit('USER_UPDATED', accountA);
    mock.emit('TOKEN_REFRESHED', refreshedA);
  });
  return { ...hook, mock, start, updateAndRefresh };
}

async function succeed(operation: ReturnType<Awaited<ReturnType<typeof setup>>['start']>) {
  await act(async () => {
    operation.pending.resolve({ data: { user: accountA.user }, error: null });
    await operation.completion;
  });
}

describe('recovery completion ownership across SDK refresh', () => {
  it.each(['repeated-refresh', 'refresh-before-update'] as const)(
    'finishes only after success and keeps the latest session across %s', async sequence => {
      const { result, mock, start, updateAndRefresh } = await setup();
      const operation = start();
      if (sequence === 'refresh-before-update') act(() => mock.emit('TOKEN_REFRESHED', refreshedA));
      updateAndRefresh();
      const latest = { ...refreshedA, access_token: 'synthetic-latest-a' };
      act(() => mock.emit('TOKEN_REFRESHED', latest));
      expect(result.current.isPasswordRecovery).toBe(true);
      await succeed(operation);
      expect(result.current.isPasswordRecovery).toBe(false);
      expect(result.current.session).toBe(latest);
      act(() => mock.emit('TOKEN_REFRESHED', latest));
      expect(result.current.isPasswordRecovery).toBe(false);
    });

  it.each(['same-user-recovery', 'different-account', 'new-same-user-session', 'logout-return'] as const)(
    'cannot clear a newer flow after %s', async transition => {
      const { result, mock, start, updateAndRefresh } = await setup();
      const operation = start();
      updateAndRefresh();
      const next = transition === 'different-account' ? accountB
        : transition === 'new-same-user-session' ? { ...refreshedA, access_token: 'synthetic-new-login-a' }
          : refreshedA;
      act(() => {
        if (transition === 'logout-return') mock.emit('SIGNED_OUT', null);
        mock.emit(transition === 'new-same-user-session' ? 'SIGNED_IN' : 'PASSWORD_RECOVERY', next);
      });
      expect(result.current.isPasswordRecovery).toBe(true);
      await succeed(operation);
      expect(result.current.isPasswordRecovery).toBe(true);
      expect(result.current.session).toBe(next);
      expect(result.current.error).toBeNull();
    });

  it('an older completion and its cleanup cannot finish or discard a newer pending update', async () => {
    const { result, mock, start, updateAndRefresh } = await setup();
    const older = start();
    updateAndRefresh();
    const newer = start();
    await succeed(older);
    expect(result.current.isPasswordRecovery).toBe(true);
    const latest = { ...refreshedA, access_token: 'synthetic-newer-update-a' };
    act(() => { mock.emit('USER_UPDATED', refreshedA); mock.emit('TOKEN_REFRESHED', latest); });
    await succeed(newer);
    expect(result.current.isPasswordRecovery).toBe(false);
    expect(result.current.session).toBe(latest);
  });

  it('a newer non-password action invalidates completion even before its SDK event', async () => {
    const { result, mock, start, updateAndRefresh } = await setup();
    const operation = start();
    updateAndRefresh();
    const login = deferred<{ data: { session: Session }; error: null }>();
    mock.client.auth.signInWithPassword.mockReturnValueOnce(login.promise);
    let completion!: Promise<void>;
    act(() => { completion = result.current.signIn('b@example.test', 'synthetic-password'); });
    await succeed(operation);
    expect(result.current.isPasswordRecovery).toBe(true);
    expect(result.current.session).toBe(refreshedA);
    await act(async () => { login.resolve({ data: { session: accountB }, error: null }); await completion; });
    expect(result.current.session).toBe(accountB);
    expect(result.current.isPasswordRecovery).toBe(false);
  });

  it.each(['sdk-error', 'cancelled'] as const)('does not finish recovery after %s despite matching SDK events', async outcome => {
    const { result, mock, start, updateAndRefresh } = await setup();
    const operation = start();
    const rejected = expect(operation.completion).rejects.toThrow();
    updateAndRefresh();
    await act(async () => {
      if (outcome === 'cancelled') operation.pending.reject(new DOMException('Synthetic cancellation', 'AbortError'));
      else operation.pending.resolve({ data: { user: null }, error: new Error('Synthetic update failure') });
      await rejected;
    });
    expect(result.current.isPasswordRecovery).toBe(true);
    expect(result.current.session).toBe(refreshedA);
    act(() => { mock.emit('USER_UPDATED', refreshedA); mock.emit('TOKEN_REFRESHED', refreshedA); });
    expect(result.current.isPasswordRecovery).toBe(true);
  });

  it('does not finish recovery for a mismatched returned user', async () => {
    const { result, start, updateAndRefresh } = await setup();
    const operation = start();
    updateAndRefresh();
    await act(async () => {
      operation.pending.resolve({ data: { user: accountB.user }, error: null });
      await operation.completion;
    });
    expect(result.current.isPasswordRecovery).toBe(true);
    expect(result.current.session).toBe(refreshedA);
  });

  it('ignores completion after unmount and preserves a separately mounted recovery flow', async () => {
    const first = await setup();
    const operation = first.start();
    first.updateAndRefresh();
    first.unmount();
    expect(first.mock.listeners.size).toBe(0);
    const second = await setup();
    await succeed(operation);
    expect(second.result.current.isPasswordRecovery).toBe(true);
    expect(second.result.current.session).toBe(accountA);
    expect(first.mock.unsubscribes.every(fn => fn.mock.calls.length === 1)).toBe(true);
  });
});
