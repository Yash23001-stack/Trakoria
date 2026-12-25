// Entry for Cloudflare Workers.
import { handle } from './handler.ts';

type Env = { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; CORS_ORIGINS: string };

export default {
  fetch: (request: Request, env: Env) => handle(request, {
    url: env.SUPABASE_URL.replace(/\/+$/, ''), anonKey: env.SUPABASE_ANON_KEY, audience: 'authenticated',
    origins: env.CORS_ORIGINS.split(',').map((origin) => origin.trim()).filter(Boolean),
  }),
};
