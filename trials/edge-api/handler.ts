// Read-only trial API (BUG-030). Web standards only, so it runs on Supabase Edge Functions and Cloudflare Workers.
import { HttpError, currentUser } from './auth.ts';
import { dashboard, isDate, type Context } from './dashboard.ts';

export type Settings = { url: string; anonKey: string; audience: string; origins: string[] };

function context(query: URLSearchParams): Context {
  const month = query.get('month');
  const today = query.get('today');
  if (month === null || today === null) {
    throw new HttpError(422, 'Provide both month (YYYY-MM) and today (YYYY-MM-DD).');
  }
  if (!/^\d{4}-\d{2}$/.test(month) || !isDate(`${month}-01`) || month === '9999-12' || !isDate(today)) {
    throw new HttpError(422, 'Invalid month or today value.');
  }
  return { month, today };
}

async function answer(request: Request, settings: Settings): Promise<unknown> {
  const url = new URL(request.url);
  // Supabase puts the function name in front of the path.
  const path = url.pathname.slice(Math.max(0, url.pathname.search(/\/(healthz|api\/)/)));
  if (path === '/healthz') return { status: 'ok' };
  if (path !== '/api/auth/me' && path !== '/api/secure/data') throw new HttpError(404, 'Not Found');
  if (request.method !== 'GET') throw new HttpError(405, 'Method Not Allowed');
  const user = await currentUser(request.headers.get('Authorization'), settings);
  if (path === '/api/auth/me') return { user_id: user.user_id, email: user.email };
  return dashboard({ url: settings.url, anonKey: settings.anonKey, user }, context(url.searchParams));
}

export async function handle(request: Request, settings: Settings): Promise<Response> {
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' });
  const origin = request.headers.get('Origin');
  if (origin && settings.origins.includes(origin)) headers.set('Access-Control-Allow-Origin', origin);
  if (request.method === 'OPTIONS') {
    headers.set('Access-Control-Allow-Methods', 'GET');
    headers.set('Access-Control-Allow-Headers', 'authorization, content-type, x-region');
    headers.set('Access-Control-Max-Age', '600');
    return new Response(null, { status: 204, headers });
  }
  try {
    return Response.json(await answer(request, settings), { headers });
  } catch (error) {
    const known = error instanceof HttpError ? error : new HttpError(500, 'Internal Server Error');
    if (known.status === 401) headers.set('WWW-Authenticate', 'Bearer');
    // The reason only: never a token, an amount or an upstream message.
    if (known.status >= 500) console.error('request failed', known.status, error instanceof Error ? error.name : 'unknown');
    return Response.json({ detail: known.detail }, { status: known.status, headers });
  }
}
