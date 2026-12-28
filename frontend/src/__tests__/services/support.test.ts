// Support requests with a mocked provider. No test contacts Web3Forms.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SUPPORT_ENDPOINT, SUPPORT_GAP_MS, isSupportConfigured, resetSupportForTests, sendSupportRequest } from '../../services/support';
import { MAX_DESCRIPTION, browserAndSystem, checkSupportRequest, supportFields, supportText, type SupportRequest } from '../../utils/support';

const KEY = '00000000-0000-4000-8000-000000000000';
const request: SupportRequest = { category: 'Bug Report', subject: ' Budget\nscreen ', description: ' It shows nothing at all. ', email: '' };
const reply = (status: number, body: unknown) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
let provider: ReturnType<typeof vi.fn>;
let warn: ReturnType<typeof vi.spyOn>;
let now = 0;

beforeEach(() => {
  resetSupportForTests();
  now = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.stubEnv('VITE_WEB3FORMS_ACCESS_KEY', KEY);
  provider = vi.fn().mockResolvedValue(reply(200, { success: true }));
  vi.stubGlobal('fetch', provider);
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('configuration', () => {
  it.each(['', 'YOUR_ACCESS_KEY', 'not a key'])('stays switched off with %j', async (key) => {
    vi.stubEnv('VITE_WEB3FORMS_ACCESS_KEY', key);
    expect(isSupportConfigured()).toBe(false);
    await expect(sendSupportRequest(request)).rejects.toThrow();
    expect(provider).not.toHaveBeenCalled();
  });
});

describe('what is sent', () => {
  it('sends exactly the listed fields and no session, account or financial data', async () => {
    localStorage.setItem('sb-synthetic-auth-token', 'secret-session-token');
    expect(await sendSupportRequest(request)).toBe('accepted');
    const [url, init] = provider.mock.calls[0] as [string, Record<string, unknown>];
    expect(url).toBe(SUPPORT_ENDPOINT);
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', cache: 'no-store', redirect: 'error' });
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json' });
    const body = JSON.parse(String(init.body)) as Record<string, string>;
    expect(Object.keys(body).sort()).toEqual([
      'access_key', 'app_version', 'browser', 'category', 'from_name', 'message', 'operating_system', 'sent_at', 'subject']);
    expect(body).toMatchObject({ access_key: KEY, subject: '[Trakoria] Bug Report: Budget screen', message: 'It shows nothing at all.' });
    expect(String(init.body)).not.toContain('secret-session-token');
    expect(body.sent_at).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/);
    localStorage.clear();
  });

  it('adds the contact email only when given, and leaves the key out of the text copy', () => {
    const withEmail = { ...request, email: ' me@example.test ' };
    expect(supportFields(withEmail).email).toBe('me@example.test');
    expect(supportFields(request)).not.toHaveProperty('email');
    expect(supportText(withEmail)).toContain('Reply to: me@example.test');
    expect(supportText(withEmail)).not.toContain(KEY);
  });

  it.each([
    ['Mozilla/5.0 (Linux; Android 15; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36', 'Chrome 156', 'Android 15'],
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1', 'Safari 19', 'iOS 19'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0', 'Edge 156', 'Windows'],
    ['something else', 'Unknown', 'Unknown'],
  ])('names the browser and system without the device model', (agent, browser, system) => {
    expect(browserAndSystem(agent)).toEqual({ browser, system });
  });
});

describe('answers', () => {
  it.each([
    ['refusal', () => reply(400, { success: false, body: { message: 'private provider detail' } }), 'rejected'],
    ['blocked site', () => reply(403, {}), 'rejected'],
    ['success false with status 200', () => reply(200, { success: false }), 'rejected'],
    ['rate limit', () => reply(429, { success: false }), 'limited'],
    ['provider failure', () => reply(500, { statusCode: 500 }), 'unconfirmed'],
    ['unreadable answer', () => reply(200, '<html>'), 'unconfirmed'],
    ['answer without a result', () => reply(200, {}), 'unconfirmed'],
    ['other success status', () => reply(202, { success: true }), 'unconfirmed'],
  ])('%s is never reported as sent', async (_name, answer, expected) => {
    provider.mockResolvedValue(answer());
    expect(await sendSupportRequest(request)).toBe(expected);
    expect(JSON.stringify(warn.mock.calls)).not.toMatch(/shows nothing|private provider|0000-4000/);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('no connection or a time-out is unconfirmed, and the wait is limited', async () => {
    provider.mockRejectedValue(new DOMException('timed out', 'TimeoutError'));
    expect(await sendSupportRequest(request)).toBe('unconfirmed');
    expect((provider.mock.calls[0][1] as { signal: unknown }).signal).toBeInstanceOf(AbortSignal);
  });
});

describe('repeats', () => {
  it('sends at most one a minute, also after an unclear answer', async () => {
    provider.mockRejectedValueOnce(new TypeError('network'));
    expect(await sendSupportRequest(request)).toBe('unconfirmed');
    now += SUPPORT_GAP_MS - 1;
    expect(await sendSupportRequest(request)).toBe('too-soon');
    expect(provider).toHaveBeenCalledTimes(1);
    now += 1;
    expect(await sendSupportRequest(request)).toBe('accepted');
  });

  it('allows a corrected request straight after a clear refusal', async () => {
    provider.mockResolvedValueOnce(reply(400, { success: false }));
    expect(await sendSupportRequest(request)).toBe('rejected');
    expect(await sendSupportRequest(request)).toBe('accepted');
  });
});

describe('validation', () => {
  it.each([
    [{ subject: ' ' }, 'subject'], [{ subject: 'x'.repeat(121) }, 'subject'],
    [{ description: ' \n ' }, 'description'], [{ description: 'help' }, 'description'], [{ description: 'x'.repeat(MAX_DESCRIPTION + 1) }, 'description'],
    [{ email: 'nope' }, 'email'], [{ email: 'a@b.test, c@d.test' }, 'email'], [{ email: `${'a'.repeat(250)}@b.test` }, 'email'],
  ])('refuses %j', (change, field) => {
    expect(Object.keys(checkSupportRequest({ ...request, ...change }))).toEqual([field]);
  });
  it('accepts the limits', () => {
    expect(checkSupportRequest({ ...request, subject: 'x'.repeat(120), description: 'x'.repeat(MAX_DESCRIPTION), email: 'a@b.test' })).toEqual({});
  });
});
