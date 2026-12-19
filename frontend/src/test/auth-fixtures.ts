import type { AuthChangeEvent, Session } from '@supabase/supabase-js';
import { vi } from 'vitest';

export const syntheticSession = {
  access_token: 'synthetic-access', refresh_token: 'synthetic-refresh',
  expires_in: 3600, token_type: 'bearer', expires_at: 4102444800,
  user: { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated',
    app_metadata: {}, user_metadata: {}, created_at: '2026-10-21T00:00:00Z' },
} as Session;

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

export function authClientMock(initial: Session | null = syntheticSession) {
  const listeners = new Set<(event: AuthChangeEvent, session: Session | null) => void>();
  const emit = (event: AuthChangeEvent, session: Session | null) => listeners.forEach(fn => fn(event, session));
  const unsubscribes: ReturnType<typeof vi.fn>[] = [];
  const client = { auth: {
    initialize: vi.fn().mockResolvedValue({ error: null }),
    getSession: vi.fn().mockResolvedValue({ data: { session: initial }, error: null }),
    onAuthStateChange: vi.fn((callback: (event: AuthChangeEvent, session: Session | null) => void) => {
      listeners.add(callback);
      const unsubscribe = vi.fn(() => listeners.delete(callback));
      unsubscribes.push(unsubscribe);
      return { data: { subscription: { unsubscribe } } };
    }),
    signOut: vi.fn().mockImplementation(async () => { emit('SIGNED_OUT', null); return { error: null }; }),
    signInWithPassword: vi.fn().mockImplementation(async () => {
      emit('SIGNED_IN', syntheticSession); return { data: { session: syntheticSession }, error: null };
    }),
    updateUser: vi.fn().mockImplementation(async () => {
      emit('USER_UPDATED', syntheticSession); return { data: { user: syntheticSession.user }, error: null };
    }),
    signInWithOAuth: vi.fn().mockResolvedValue({ error: null }),
  } };
  return { client, emit, listeners, unsubscribes };
}
