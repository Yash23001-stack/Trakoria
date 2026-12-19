import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import App from '../../App';
import { createSupabaseBrowserClient, resetSupabaseBrowserClientForTests } from '../../services/supabase';

vi.mock('../../pages/DashboardPage', () => ({ default: ({ accountBoard }: { accountBoard: ReactNode }) => <main>Memory-session dashboard{accountBoard}</main> }));
afterEach(async () => {
  cleanup();
  await createSupabaseBrowserClient().auth.dispose();
  resetSupabaseBrowserClientForTests();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

it('uses SDK memory fallback with denied storage and retains the session across reactive completion/logout', async () => {
  // Real installed SDK; only HTTP and browser storage are mocked. No custom token storage.
  resetSupabaseBrowserClientForTests();
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Synthetic storage denied', 'SecurityError'); });
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Synthetic storage denied', 'SecurityError'); });
  vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => { throw new DOMException('Synthetic storage denied', 'SecurityError'); });
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => { throw new DOMException('Synthetic storage unavailable', 'SecurityError'); });
  const user = { id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-10-21T00:00:00Z' };
  const jwt = [JSON.stringify({ alg: 'RS256', typ: 'JWT' }), JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 }), 'synthetic-signature'].map(value => btoa(value)).join('.');
  window.history.replaceState(null, '', '/auth/callback#' + new URLSearchParams({ access_token: jwt, refresh_token: 'synthetic-refresh', expires_in: '3600', token_type: 'bearer' }));
  const fetchMock = vi.fn(async (input: Parameters<typeof fetch>[0]) => {
    const path = new URL(String(input)).pathname;
    if (path === '/auth/v1/user') return new Response(JSON.stringify(user));
    if (path === '/api/auth/me') return new Response(JSON.stringify({ user_id: user.id, email: null }));
    if (path === '/api/secure/data') return new Response(JSON.stringify({ transactions: [], config: { currency: 'INR', budgets: {}, monthlyBudget: 0 } }));
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
    throw new Error('Unmocked endpoint forbidden');
  });
  vi.stubGlobal('fetch', fetchMock);
  render(<App />);
  await screen.findByText('Memory-session dashboard');
  expect(window.location.pathname).toBe('/');
  expect(window.location.hash).toBe('');
  expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/me'))).toHaveLength(1);
  expect((await createSupabaseBrowserClient().auth.getSession()).data.session).toBeTruthy();
  await userEvent.setup().click(screen.getByRole('button', { name: /logout/i }));
  await screen.findByRole('button', { name: /continue with google/i });
  expect((await createSupabaseBrowserClient().auth.getSession()).data.session).toBeNull();
});
