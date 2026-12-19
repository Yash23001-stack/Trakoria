import { act, render, screen, waitFor } from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import type { Session } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../../auth/AuthProvider';
import { useAuth } from '../../auth/useAuth';
import { createSupabaseBrowserClient } from '../../services/supabase';
import { fetchAuthenticatedIdentity } from '../../services/api';
import { IdentityRequestError } from '../../services/identity';
import { authClientMock, deferred, syntheticSession as session } from '../../test/auth-fixtures';

vi.mock('../../services/supabase', () => ({ createSupabaseBrowserClient: vi.fn() }));
vi.mock('../../services/api', () => ({ fetchAuthenticatedIdentity: vi.fn() }));
let latest: ReturnType<typeof useAuth>;
function Probe() {
  const auth = useAuth();
  useEffect(() => { latest = auth; });
  return <div>{auth.loading ? 'restoring' : auth.session ? 'signed-in' : 'signed-out'}</div>;
}
function mount(mock = authClientMock()) {
  vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
  return { ...mock, ...render(<AuthProvider><Probe /></AuthProvider>) };
}
beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
  vi.mocked(fetchAuthenticatedIdentity).mockResolvedValue({ user_id: session.user.id, email: null });
});

describe('ordered restoration and lifecycle', () => {
  it.each(['SIGNED_IN', 'SIGNED_OUT', 'TOKEN_REFRESHED', 'INITIAL_SESSION'] as const)('ignores a delayed restore after %s', async event => {
    const restoration = deferred<{ data: { session: Session | null }; error: null }>();
    const mock = authClientMock();
    mock.client.auth.getSession.mockReturnValue(restoration.promise);
    mount(mock);
    await waitFor(() => expect(mock.client.auth.getSession).toHaveBeenCalledOnce());
    const next = event === 'SIGNED_OUT' ? null : { ...session, access_token: 'synthetic-new' };
    act(() => mock.emit(event, next));
    await act(async () => restoration.resolve({ data: { session: event === 'SIGNED_OUT' ? session : null }, error: null }));
    expect(latest.session).toEqual(next);
    if (event !== 'INITIAL_SESSION') {
      act(() => mock.emit('INITIAL_SESSION', event === 'SIGNED_OUT' ? session : null));
      expect(latest.session).toEqual(next);
    }
  });

  it('handles a rejected restoration promise without hanging', async () => {
    const mock = authClientMock();
    mock.client.auth.getSession.mockRejectedValue(new Error('Synthetic restoration unavailable'));
    mount(mock);
    expect(await screen.findByText('signed-out')).toBeInTheDocument();
    expect(latest.error).toMatch(/restoration unavailable/);
    act(() => mock.emit('INITIAL_SESSION', session));
    expect(latest.session).toBeNull();
  });

  it('deduplicates repeated same-token events and verifies a refreshed token once', async () => {
    const mock = mount();
    await screen.findByText('signed-in');
    await waitFor(() => expect(latest.identityVerified).toBe(true));
    act(() => { mock.emit('INITIAL_SESSION', { ...session }); mock.emit('SIGNED_IN', { ...session }); });
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(1);
    act(() => mock.emit('TOKEN_REFRESHED', { ...session, access_token: 'synthetic-refreshed' }));
    await waitFor(() => expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2));
  });

  it('unsubscribes on StrictMode replay and each real unmount, ignoring late restores', async () => {
    const mock = authClientMock(null);
    vi.mocked(createSupabaseBrowserClient).mockReturnValue(mock.client as never);
    const first = render(<StrictMode><AuthProvider><Probe /></AuthProvider></StrictMode>);
    await screen.findByText('signed-out');
    expect(mock.listeners.size).toBe(1);
    first.unmount();
    expect(mock.listeners.size).toBe(0);
    const pending = deferred<{ data: { session: Session }; error: null }>();
    mock.client.auth.getSession.mockReturnValue(pending.promise);
    const second = render(<AuthProvider><Probe /></AuthProvider>);
    await waitFor(() => expect(mock.listeners.size).toBe(1));
    second.unmount();
    await act(async () => pending.resolve({ data: { session }, error: null }));
    expect(mock.listeners.size).toBe(0);
    expect(mock.unsubscribes.every(fn => fn.mock.calls.length === 1)).toBe(true);
    expect(fetchAuthenticatedIdentity).not.toHaveBeenCalled();
  });

  it('preserves recovery across ordinary events, then ends it on successful password update', async () => {
    window.history.replaceState(null, '', '/auth/recovery');
    const mock = mount();
    await screen.findByText('signed-in');
    act(() => mock.emit('PASSWORD_RECOVERY', session));
    for (const event of ['TOKEN_REFRESHED', 'SIGNED_IN', 'INITIAL_SESSION', 'USER_UPDATED'] as const) {
      act(() => mock.emit(event, { ...session }));
      expect(latest.isPasswordRecovery).toBe(true);
    }
    await act(async () => latest.updatePassword('synthetic-password-42'));
    expect(latest.isPasswordRecovery).toBe(false);
    act(() => mock.emit('TOKEN_REFRESHED', session));
    expect(latest.isPasswordRecovery).toBe(false);
  });

  it('retains recovery after a failed update and clears it on confirmed signout', async () => {
    const mock = mount(); await screen.findByText('signed-in');
    act(() => mock.emit('PASSWORD_RECOVERY', session));
    mock.client.auth.updateUser.mockResolvedValue({ data: { user: null }, error: new Error('Synthetic update failed') });
    await act(async () => { await expect(latest.updatePassword('synthetic')).rejects.toThrow(); });
    expect(latest.isPasswordRecovery).toBe(true);
    await act(async () => latest.signOut());
    expect(latest.isPasswordRecovery).toBe(false);
    expect(latest.session).toBeNull();
    await act(async () => latest.signIn('synthetic@example.test', 'synthetic'));
    expect(latest.session).toBeTruthy();
    expect(latest.isPasswordRecovery).toBe(false);
  });
});

describe('identity cancellation and retry', () => {
  it('preserves the session on temporary failure and supports a successful retry', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(new IdentityRequestError('unavailable', 'Synthetic timeout'));
    const mock = mount();
    await waitFor(() => expect(latest.identityStatus).toBe('unavailable'));
    expect(latest.session).toBeTruthy();
    expect(mock.client.auth.signOut).not.toHaveBeenCalled();
    act(() => latest.retryBackendIdentity());
    await waitFor(() => expect(latest.identityStatus).toBe('verified'));
    expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(2);
  });

  it('distinguishes invalid-session responses from temporary unavailability', async () => {
    vi.mocked(fetchAuthenticatedIdentity).mockRejectedValueOnce(new IdentityRequestError('invalid-session', 'Synthetic expired session'));
    const mock = mount();
    await waitFor(() => expect(latest.identityStatus).toBe('invalid-session'));
    expect(latest.identityVerified).toBe(false);
    expect(mock.client.auth.signOut).not.toHaveBeenCalled();
  });

  it('aborts on token change/unmount and ignores a late uncancellable response', async () => {
    const pending = deferred<{ user_id: string; email: null }>();
    vi.mocked(fetchAuthenticatedIdentity).mockReturnValueOnce(pending.promise);
    const mock = mount();
    await waitFor(() => expect(fetchAuthenticatedIdentity).toHaveBeenCalledOnce());
    const firstSignal = vi.mocked(fetchAuthenticatedIdentity).mock.calls[0][1]?.signal;
    act(() => mock.emit('TOKEN_REFRESHED', { ...session, access_token: 'synthetic-new' }));
    await waitFor(() => expect(latest.identityVerified).toBe(true));
    expect(firstSignal?.aborted).toBe(true);
    await act(async () => pending.resolve({ user_id: 'synthetic-stale', email: null }));
    expect(latest.backendIdentity?.user_id).toBe(session.user.id);
    const hanging = deferred<{ user_id: string; email: null }>();
    vi.mocked(fetchAuthenticatedIdentity).mockReturnValueOnce(hanging.promise);
    act(() => latest.retryBackendIdentity());
    await waitFor(() => expect(fetchAuthenticatedIdentity).toHaveBeenCalledTimes(3));
    const signal = vi.mocked(fetchAuthenticatedIdentity).mock.calls[2][1]?.signal;
    mock.unmount(); expect(signal?.aborted).toBe(true);
    await act(async () => hanging.resolve({ user_id: 'synthetic-late', email: null }));
  });
});
