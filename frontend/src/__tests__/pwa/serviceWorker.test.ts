// T-014: the service worker may show an offline page, and must never touch or store data.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import source from '../../../public/sw.js?raw';
import { registerServiceWorker } from '../../pwa/registerServiceWorker';

type Listener = (event: Record<string, unknown>) => void;
let listeners: Record<string, Listener>;
let network: ReturnType<typeof vi.fn>;
let worker: { addEventListener: (name: string, listener: Listener) => void; skipWaiting: ReturnType<typeof vi.fn>; clients: { claim: ReturnType<typeof vi.fn> } };

beforeEach(() => {
  listeners = {};
  network = vi.fn();
  worker = { addEventListener: (name, listener) => { listeners[name] = listener; }, skipWaiting: vi.fn(), clients: { claim: vi.fn() } };
  new Function('self', 'fetch', source)(worker, network);
});

function request(mode: string, url: string) {
  const respondWith = vi.fn();
  const asked = { mode, url };
  listeners.fetch({ request: asked, respondWith });
  return { respondWith, asked };
}

describe('service worker', () => {
  it('leaves API, sign-in and file requests to the browser', () => {
    for (const [mode, url] of [
      ['cors', 'https://trakoria-api.onrender.com/api/secure/data'],
      ['cors', 'https://project.supabase.co/auth/v1/token'],
      ['same-origin', 'https://trakoria.pages.dev/assets/index.js'],
      ['no-cors', 'https://trakoria.pages.dev/assets/index.css'],
    ]) {
      expect(request(mode, url).respondWith).not.toHaveBeenCalled();
    }
    expect(network).not.toHaveBeenCalled();
  });

  it('opens pages from the network, including the Google sign-in return', async () => {
    const page = new Response('app');
    network.mockResolvedValue(page);
    const { respondWith, asked } = request('navigate', 'https://trakoria.pages.dev/auth/callback?code=synthetic');
    expect(await respondWith.mock.calls[0][0]).toBe(page);
    expect(network).toHaveBeenCalledExactlyOnceWith(asked);
  });

  it('shows a clear page with a way to retry when the network fails', async () => {
    network.mockRejectedValue(new TypeError('Failed to fetch'));
    const answer = await request('navigate', 'https://trakoria.pages.dev/').respondWith.mock.calls[0][0] as Response;
    expect(answer.headers.get('Content-Type')).toContain('text/html');
    expect(answer.headers.get('Cache-Control')).toBe('no-store');
    const page = new DOMParser().parseFromString(await answer.text(), 'text/html');
    expect(page.querySelector('h1')?.textContent).toBe("You're offline");
    expect(page.querySelector('a')?.getAttribute('href')).toBe('');
    expect(page.querySelectorAll('script, link, img')).toHaveLength(0);
  });

  it('uses no browser storage', () => {
    const code = source.replace(/^\s*\/\/.*$/gm, '');
    expect(code).not.toMatch(/\bcaches\b|indexedDB|\.put\(|\.add(All)?\(/);
  });

  it('takes over at once, so a corrected worker is not held back', () => {
    listeners.install({});
    listeners.activate({ waitUntil: vi.fn() });
    expect(worker.skipWaiting).toHaveBeenCalled();
    expect(worker.clients.claim).toHaveBeenCalled();
  });
});

describe('registration', () => {
  it('always checks the published worker, and a refusal does not break the app', async () => {
    const register = vi.fn().mockRejectedValue(new Error('blocked'));
    vi.stubGlobal('navigator', { serviceWorker: { register } });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(registerServiceWorker()).resolves.toBeUndefined();
    expect(register).toHaveBeenCalledWith('/sw.js', { updateViaCache: 'none' });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
    vi.unstubAllGlobals();
  });
});
