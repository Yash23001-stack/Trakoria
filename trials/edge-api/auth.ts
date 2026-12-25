// Verifies Supabase access tokens as backend/auth.py does: signature, issuer, audience, expiry.

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly detail: string) { super(detail); }
}

export type User = { user_id: string; email: string | null; token: string };
export type AuthSettings = { url: string; audience: string };
type Jwk = JsonWebKey & { kid?: string };
type Claims = { sub?: unknown; email?: unknown; iss?: unknown; aud?: unknown; exp?: unknown; nbf?: unknown; iat?: unknown };

const KEYS_LIFETIME_MS = 300_000;
const KEYS_TIMEOUT_MS = 10_000;
/** Unknown key ids may ask for fresh keys only this often, so bad tokens cannot flood the provider. */
const REFRESH_GAP_MS = 30_000;
const ALGORITHMS = {
  ES256: { kty: 'EC', load: { name: 'ECDSA', namedCurve: 'P-256' }, check: { name: 'ECDSA', hash: 'SHA-256' } },
  RS256: { kty: 'RSA', load: { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, check: { name: 'RSASSA-PKCS1-v1_5' } },
} as const;

const invalid = () => new HttpError(401, 'Token is invalid.');
const unavailable = () => new HttpError(503, 'Sign-in verification is temporarily unavailable. Please try again.');

// Public signing keys only; never tokens or users.
let cache: { url: string; loaded: number; keys: Jwk[]; ready: Map<string, Promise<CryptoKey>> } | null = null;

async function loadKeys(url: string): Promise<NonNullable<typeof cache>> {
  try {
    const response = await fetch(`${url}/auth/v1/.well-known/jwks.json`, { signal: AbortSignal.timeout(KEYS_TIMEOUT_MS) });
    const body = await response.json() as { keys?: unknown };
    if (!response.ok || !Array.isArray(body.keys) || body.keys.length === 0) throw new Error('unusable keys');
    cache = { url, loaded: Date.now(), keys: body.keys as Jwk[], ready: new Map() };
    return cache;
  } catch {
    throw unavailable();
  }
}

async function signingKey(url: string, kid: string, algorithm: keyof typeof ALGORITHMS): Promise<CryptoKey> {
  const { kty, load } = ALGORITHMS[algorithm];
  let held = cache?.url === url && Date.now() - cache.loaded < KEYS_LIFETIME_MS ? cache : await loadKeys(url);
  let jwk = held.keys.find((key) => key.kid === kid);
  if (!jwk && Date.now() - held.loaded > REFRESH_GAP_MS) {
    held = await loadKeys(url);
    jwk = held.keys.find((key) => key.kid === kid);
  }
  if (!jwk || jwk.kty !== kty || (jwk.alg && jwk.alg !== algorithm) || (jwk.use && jwk.use !== 'sig')) throw invalid();
  let key = held.ready.get(kid);
  if (!key) {
    key = crypto.subtle.importKey('jwk', jwk, load, false, ['verify']);
    held.ready.set(kid, key);
  }
  return key;
}

function bytes(part: string): Uint8Array<ArrayBuffer> {
  if (!/^[A-Za-z0-9_-]+$/.test(part)) throw invalid();
  return Uint8Array.from(atob(part.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));
}

function decoded(part: string): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes(part)));
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}

async function verified(token: string, url: string): Promise<Claims> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) throw invalid();
    const { alg, kid, crit } = decoded(parts[0]);
    if ((alg !== 'ES256' && alg !== 'RS256') || typeof kid !== 'string' || crit !== undefined) throw invalid();
    const key = await signingKey(url, kid, alg);
    const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    if (!await crypto.subtle.verify(ALGORITHMS[alg].check, key, bytes(parts[2]), signed)) throw invalid();
    return decoded(parts[1]);
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw invalid();
  }
}

export async function currentUser(authorization: string | null, settings: AuthSettings): Promise<User> {
  const [scheme, ...rest] = (authorization ?? '').split(' ');
  const token = rest.join(' ').trim();
  if (scheme.toLowerCase() !== 'bearer' || !token) throw new HttpError(401, 'Missing bearer authentication token.');

  const claims = await verified(token, settings.url);
  const now = Date.now() / 1000;
  const time = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : null);
  const expires = time(claims.exp);
  if (expires === null || claims.sub === undefined || claims.aud === undefined || claims.iss === undefined) throw invalid();
  if (claims.iat !== undefined && (time(claims.iat) ?? Infinity) > now) throw invalid();
  if (claims.nbf !== undefined && (time(claims.nbf) ?? Infinity) > now) throw invalid();
  if (expires <= now) throw new HttpError(401, 'Token has expired.');
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== `${settings.url}/auth/v1` || !audiences.includes(settings.audience)) throw invalid();
  if (typeof claims.sub !== 'string' || !claims.sub.trim()) throw new HttpError(401, 'Token is missing a subject.');
  return { user_id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null, token };
}
