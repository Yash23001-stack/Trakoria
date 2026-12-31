// BUG-023/024: guard the Cloudflare Pages _headers file.
import { describe, expect, it } from 'vitest';
import headersText from '../../../public/_headers?raw';
import viteConfigText from '../../../vite.config.js?raw';

type Rules = Record<string, Record<string, string>>;

function parseHeaders(text: string): Rules {
  const rules: Rules = {};
  let current = '';
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) {
      current = line.trim();
      rules[current] = {};
      continue;
    }
    const at = line.indexOf(':');
    rules[current][line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  return rules;
}

const rules = parseHeaders(headersText);
const all = rules['/*'];
const csp = Object.fromEntries(
  (all['Content-Security-Policy'] ?? '')
    .split(';').map((part) => part.trim()).filter(Boolean)
    .map((part) => [part.split(/\s+/)[0], part.split(/\s+/).slice(1)]),
);

describe('Cloudflare _headers', () => {
  it('blocks framing and sets the basic hardening headers on every page', () => {
    expect(all['X-Frame-Options']).toBe('DENY');
    expect(all['X-Content-Type-Options']).toBe('nosniff');
    expect(all['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
    expect(all['Permissions-Policy']).toMatch(/camera=\(\).*microphone=\(\).*geolocation=\(\)/);
  });

  it('enforces the CSP (BUG-023), not report-only', () => {
    expect(all['Content-Security-Policy']).toBeTruthy();
    expect(all['Content-Security-Policy-Report-Only']).toBeUndefined();
  });

  it('has a CSP that allows only the origins the app uses', () => {
    expect(csp['frame-ancestors']).toEqual(["'none'"]);
    expect(csp['script-src']).toEqual(["'self'"]);
    expect(csp['object-src']).toEqual(["'none'"]);
    expect(csp['connect-src']).toEqual(expect.arrayContaining([
      "'self'", 'https://trakoria.vercel.app', 'https://trakoria-api.onrender.com', 'https://trakoria-api-2.onrender.com',
      'https://suxgcpyyhjavgprnlfxj.supabase.co', 'wss://suxgcpyyhjavgprnlfxj.supabase.co', 'https://api.web3forms.com',
    ]));
    expect(csp['connect-src'].some((source: string) => source === '*' || source.includes('*.'))).toBe(false);
  });

  it('caches hashed assets for a year but not the HTML', () => {
    expect(rules['/assets/*']['Cache-Control']).toBe('public, max-age=31536000, immutable');
    expect(all['Cache-Control']).toBeUndefined();
  });

  it('checks the service worker and manifest on every visit (T-014)', () => {
    expect(rules['/sw.js']['Cache-Control']).toBe('no-cache');
    expect(rules['/manifest.webmanifest']['Cache-Control']).toBe('no-cache');
  });

  it('every built asset is under /assets/ (so index.html stays revalidated)', () => {
    expect(viteConfigText).not.toMatch(/assetsDir\s*:/);
  });
});
