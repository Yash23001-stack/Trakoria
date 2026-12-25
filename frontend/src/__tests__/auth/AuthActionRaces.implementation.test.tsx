import { act, renderHook, waitFor } from '@testing-library/react';
import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import { useAuth } from '../../auth/useAuth';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { fetchAuthenticatedIdentity } from '../../services/api';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function session(id: string, token = `synthetic-${id}`): Session {
  return { access_token: token, refresh_token: 'synthetic-refresh', expires_in: 3600,
    token_type: 'bearer', user: { id, email: `${id}@example.test`, app_metadata: {},
      user_metadata: {}, aud: 'authenticated', created_at: '2026-10-21T00:00:00Z' } };
}
const a = session('a');
const b = session('b');

async function setup(initial: Session | null = a) {
  let emit!: (event: AuthChangeEvent, next: Session | null) => void;
  const auth = {
    initialize: vi.fn().mockResolvedValue({ error: null }),
    getSession: vi.fn().mockResolvedValue({ data: { session: initial }, error: null }),
    onAuthStateChange: vi.fn(callback => {
      emit = callback;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    }),
    signInWithPassword: vi.fn(), signUp: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(),
    resetPasswordForEmail: vi.fn().mockResolvedValue({ error: null }),
    signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
  };
  vi.mocked(createSupabaseBrowserClient).mockReturnValue({ auth } as never);
  const hook = renderHook(() => useAuth(), { wrapper: AuthProvider });
  await waitFor(() => expect(hook.result.current.loading).toBe(false));
  return { ...hook, auth, emit: (event: AuthChangeEvent, next: Session | null) => act(() => emit(event, next)) };
}

beforeEach(() => {
  vi.resetAllMocks();
  window.history.replaceState(null, '', '/');
  vi.mocked(fetchAuthenticatedIdentity).mockImplementation(async token => ({
    user_id: token === b.access_token ? 'b' : 'a', email: null,
  }));
});

describe('auth action ordering', () => {
  it.each(['signIn', 'signUp', 'updatePassword', 'signOut'] as const)(
    'ignores delayed %s completion after a newer recovery session', async action => {
      const { result, auth, emit } = await setup();
      const pending = deferred<never>();
      const method = { signIn: auth.signInWithPassword, signUp: auth.signUp,
        updatePassword: auth.updateUser, signOut: auth.signOut }[action];
      method.mockReturnValue(pending.promise);
      let completion!: Promise<unknown>;
      act(() => {
        completion = action === 'signIn' || action === 'signUp'
          ? result.current[action]('a@example.test', 'synthetic-password')
          : action === 'updatePassword' ? result.current.updatePassword('synthetic-password')
            : result.current.signOut();
      });
      emit('PASSWORD_RECOVERY', b);
      await act(async () => {
        pending.resolve({ data: { session: a, user: a.user }, error: null } as never);
        await completion;
      });
      expect(result.current.session).toBe(b);
      expect(result.current.isPasswordRecovery).toBe(true);
      expect(result.current.error).toBeNull();
    });

  it.each(['signIn', 'signUp', 'updatePassword'] as const)(
    'ignores delayed %s after logout', async action => {
      const { result, auth, emit } = await setup();
      const pending = deferred<never>();
      const method = { signIn: auth.signInWithPassword, signUp: auth.signUp,
        updatePassword: auth.updateUser }[action];
      method.mockReturnValue(pending.promise);
      let completion!: Promise<unknown>;
      act(() => {
        completion = action === 'updatePassword' ? result.current.updatePassword('synthetic-password')
          : result.current[action]('a@example.test', 'synthetic-password');
      });
      emit('SIGNED_OUT', null);
      await act(async () => {
        pending.resolve({ data: { session: a, user: a.user }, error: null } as never);
        await completion;
      });
      expect(result.current.session).toBeNull();
      expect(result.current.isPasswordRecovery).toBe(false);
    });

  it('keeps the newer explicit sign-in when promises resolve in reverse order', async () => {
    const { result, auth } = await setup(null);
    const first = deferred<never>();
    auth.signInWithPassword.mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ data: { session: b }, error: null });
    let old!: Promise<unknown>;
    act(() => { old = result.current.signIn('a@example.test', 'synthetic-password'); });
    await act(async () => { await result.current.signIn('b@example.test', 'synthetic-password'); });
    await act(async () => { first.resolve({ data: { session: a }, error: null } as never); await old; });
    expect(result.current.session).toBe(b);
  });

  it('does not replace refreshed session tokens with a delayed password-update snapshot', async () => {
    const { result, auth, emit } = await setup();
    const pending = deferred<never>();
    auth.updateUser.mockReturnValue(pending.promise);
    let completion!: Promise<unknown>;
    act(() => { completion = result.current.updatePassword('synthetic-password'); });
    const refreshed = session('a', 'synthetic-refreshed');
    emit('TOKEN_REFRESHED', refreshed);
    await act(async () => { pending.resolve({ data: { user: a.user }, error: null } as never); await completion; });
    expect(result.current.session).toBe(refreshed);
  });

  it.each(['signIn', 'signUp', 'updatePassword', 'signOut'] as const)(
    'preserves normal %s with its SDK event before promise completion', async action => {
      const { result, auth, emit } = await setup();
      emit('PASSWORD_RECOVERY', a);
      const method = { signIn: auth.signInWithPassword, signUp: auth.signUp,
        updatePassword: auth.updateUser, signOut: auth.signOut }[action];
      method.mockImplementation(async () => {
        emit(action === 'signOut' ? 'SIGNED_OUT' : action === 'updatePassword' ? 'USER_UPDATED' : 'SIGNED_IN',
          action === 'signOut' ? null : a);
        return { data: { session: a, user: a.user }, error: null };
      });
      await act(async () => {
        if (action === 'signIn' || action === 'signUp') await result.current[action]('a@example.test', 'synthetic-password');
        else if (action === 'updatePassword') await result.current.updatePassword('synthetic-password');
        else await result.current.signOut();
      });
      expect(result.current.session).toBe(action === 'signOut' ? null : a);
      expect(result.current.isPasswordRecovery).toBe(false);
    });

  it('ignores stale errors while still rejecting the caller promise', async () => {
    const { result, auth, emit } = await setup();
    const pending = deferred<never>();
    auth.signInWithPassword.mockReturnValue(pending.promise);
    let completion!: Promise<unknown>;
    act(() => { completion = result.current.signIn('a@example.test', 'synthetic-password'); });
    const rejected = expect(completion).rejects.toThrow('Synthetic failure');
    emit('SIGNED_IN', b);
    await act(async () => {
      pending.resolve({ error: new Error('Synthetic failure') } as never);
      await rejected;
    });
    expect(result.current.session).toBe(b);
    expect(result.current.error).toBeNull();
  });

  it('does not restore obsolete backend identity after switching or logging out', async () => {
    const pending = deferred<{ user_id: string; email: null }>();
    vi.mocked(fetchAuthenticatedIdentity).mockReturnValueOnce(pending.promise);
    const { result, emit } = await setup();
    emit('SIGNED_IN', b);
    await waitFor(() => expect(result.current.backendIdentity?.user_id).toBe('b'));
    emit('SIGNED_OUT', null);
    await act(async () => { pending.resolve({ user_id: 'a', email: null }); await pending.promise; });
    expect(result.current.backendIdentity).toBeNull();
    expect(result.current.identityVerified).toBe(false);
  });
});
