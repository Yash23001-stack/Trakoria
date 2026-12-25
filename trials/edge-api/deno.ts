// Entry for Deno, the runtime of Supabase Edge Functions.
import { handle } from './handler.ts';

declare const Deno: { env: { get(name: string): string | undefined }; serve(options: object, handler: (request: Request) => Promise<Response>): unknown };

const settings = {
  url: (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, ''),
  anonKey: Deno.env.get('SUPABASE_ANON_KEY') ?? '',
  audience: 'authenticated',
  origins: (Deno.env.get('CORS_ORIGINS') ?? '').split(',').map((origin) => origin.trim()).filter(Boolean),
};
if (!settings.url || !settings.anonKey) throw new Error('SUPABASE_URL and SUPABASE_ANON_KEY are required.');

Deno.serve({ hostname: '127.0.0.1', port: Number(Deno.env.get('PORT') ?? 4193) }, (request) => handle(request, settings));
