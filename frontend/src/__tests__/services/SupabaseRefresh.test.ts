import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { afterEach, expect, it, vi } from 'vitest';
import { syntheticSession } from '../../test/auth-fixtures';

let client: SupabaseClient | undefined;
afterEach(async () => { await client?.auth.dispose(); localStorage.clear(); });

it.each([false, true])('uses one SDK refresh for an expired session (rejected=%s)', async rejected => {
  const storageKey = `synthetic-refresh-${rejected}`;
  localStorage.setItem(storageKey, JSON.stringify({ ...syntheticSession, expires_at: Math.floor(Date.now() / 1000) - 60 }));
  const fetchMock = vi.fn(async () => new Response(JSON.stringify(rejected
    ? { code: 'refresh_token_not_found', error: 'invalid_grant', error_description: 'Synthetic rejected refresh' }
    : { ...syntheticSession, access_token: 'synthetic-refreshed', expires_in: 3600 }), { status: rejected ? 400 : 200 }));
  vi.stubGlobal('fetch', fetchMock);
  client = createClient('https://synthetic.invalid', 'synthetic-public-key', { auth: { storageKey } });
  const events: string[] = [];
  client.auth.onAuthStateChange(event => { events.push(event); });
  const result = await client.auth.getSession();
  expect(Boolean(result.data.session)).toBe(!rejected);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(events).toContain(rejected ? 'SIGNED_OUT' : 'TOKEN_REFRESHED');
});
