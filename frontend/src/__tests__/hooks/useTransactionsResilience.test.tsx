// T-013 Phase 1: loaded data survives failed refreshes, and saving again after an
// unclear result never creates a second record. Uses the real API client against a
// synthetic server that, like the real one, accepts each entry id once.
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RELOAD_WAIT_MS, useTransactions } from '../../hooks/useTransactions';
import { RETRY_WINDOW_MS } from '../../services/retry';
import type { TransactionInput } from '../../types/transaction';

type Entry = TransactionInput & { id: string };
type Outcome = 'ok' | 'lost-reply' | 'never-arrived' | 'hang' | number;

const entry: TransactionInput = { type: 'expense', category: 'food', amount: '120.50', date: '2026-12-24', note: 'Lunch' };
const dec = { month: '2026-12', today: '2026-12-24' };
const nov = { month: '2026-11', today: '2026-12-24' };

let stored: Entry[];
let sent: Entry[];
let reads: number;
let nextWrites: Outcome[];
let readOutcome: Outcome;

let expiredToken: boolean;
const response = (status: number, body: unknown = {}) => ({ ok: status < 300, status, json: async () => body });

async function server(url: string, init: { method?: string; body?: unknown } = {}) {
  if (init.method === undefined) {
    reads += 1;
    if (readOutcome === 'hang') return new Promise(() => {});
    if (readOutcome === 'never-arrived') throw new TypeError('Failed to fetch');
    if (expiredToken) return response(401, { detail: 'Token has expired.' });
    if (typeof readOutcome === 'number') return response(readOutcome);
    const month = new URL(url).searchParams.get('month') ?? '';
    return response(200, {
      transactions: stored.filter((item) => item.date.startsWith(month)),
      config: { currency: '₹', month, monthlyBudget: '0.00', budgets: {} },
    });
  }
  const outcome = nextWrites.shift() ?? 'ok';
  if (outcome === 'never-arrived') throw new TypeError('Failed to fetch');
  if (typeof outcome === 'number') return response(outcome);
  let created = true;
  if (init.method === 'POST') {
    const body = JSON.parse(String(init.body)) as Entry;
    sent.push(body);
    const existing = stored.find((item) => item.id === body.id);
    if (existing && JSON.stringify(existing) !== JSON.stringify(body)) return response(409);
    if (!existing) stored.push(body);
    created = !existing;
  }
  if (outcome === 'lost-reply') throw new TypeError('Failed to fetch');
  return response(200, { status: 'success', created });
}

type Props = { token: string | null; user: string | null; period: typeof dec };
const accountA: Props = { token: 'synthetic-a', user: 'a', period: dec };
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

async function setup(initial: Props = accountA) {
  const view = renderHook(({ token, user, period }: Props) => useTransactions(token, user, period), { initialProps: initial });
  await advance(0);
  return view;
}
async function attempt(run: () => Promise<unknown>): Promise<Error | null> {
  let failure: Error | null = null;
  await act(async () => {
    const pending = run().catch((error: Error) => { failure = error; });
    await vi.advanceTimersByTimeAsync(RELOAD_WAIT_MS);
    await pending;
  });
  return failure;
}

async function attemptResult<T>(run: () => Promise<T>): Promise<T> {
  let pending!: Promise<T>;
  await act(async () => { pending = run(); await vi.advanceTimersByTimeAsync(RELOAD_WAIT_MS); await pending; });
  return pending;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(Math, 'random').mockReturnValue(1);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  stored = [{ ...entry, id: 'existing', note: 'Already here' }];
  sent = []; reads = 0; nextWrites = []; readOutcome = 'ok'; expiredToken = false;
  vi.stubGlobal('fetch', vi.fn(server));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('loading through temporary failures', () => {
  it.each([429, 502, 503, 504, 'never-arrived'] as const)('recovers from %s without showing a failure', async (failure) => {
    readOutcome = failure;
    const { result } = await setup();
    expect(result.current.reconnecting).toBe(true);
    expect(result.current.error).toBeNull();
    readOutcome = 'ok';
    await advance(1_000);
    expect(result.current).toMatchObject({ reconnecting: false, error: null, loading: false, dataReady: true });
    expect(result.current.txns).toHaveLength(1);
  });

  it('stops within the time limit and then stays quiet', async () => {
    readOutcome = 502;
    const { result } = await setup();
    await advance(RETRY_WINDOW_MS);
    expect(result.current).toMatchObject({ reconnecting: false, loading: false, dataReady: false });
    expect(result.current.error).toMatch(/couldn't reach the server/i);
    const count = reads;
    await advance(RETRY_WINDOW_MS);
    expect(reads).toBe(count);
  });

  it('does not retry an expired session', async () => {
    readOutcome = 401;
    const { result } = await setup();
    expect(result.current.error).toMatch(/session has expired/i);
    await advance(RETRY_WINDOW_MS);
    expect(reads).toBe(1);
  });
});

describe('a lapsed access token while Supabase cannot renew it', () => {
  it('is a pending renewal, keeps the data, and recovers with the renewed token', async () => {
    const { result, rerender } = await setup();
    expiredToken = true;
    act(() => { void result.current.refresh(); });
    await advance(0);
    expect(result.current.error).toMatch(/sign-in is being renewed/i);
    expect(result.current.error).not.toMatch(/expired|sign in again/i);
    expect(result.current.txns).toHaveLength(1);
    const count = reads;
    await advance(RETRY_WINDOW_MS); // repeating the same lapsed token cannot help
    expect(reads).toBe(count);

    expiredToken = false;
    rerender({ ...accountA, token: 'synthetic-a-renewed' });
    await advance(0);
    expect(result.current).toMatchObject({ error: null, dataReady: true });
  });
});

describe('previously loaded data', () => {
  it('stays, with an error, when a refresh fails and recovers on the next try', async () => {
    const { result } = await setup();
    readOutcome = 502;
    act(() => { void result.current.refresh(); });
    await advance(0);
    expect(result.current.loading).toBe(false); // the dashboard stays mounted
    expect(result.current.txns).toHaveLength(1);
    await advance(RETRY_WINDOW_MS);
    expect(result.current.error).not.toBeNull();
    expect(result.current.dataReady).toBe(true);
    expect(result.current.txns.map((item) => item.id)).toEqual(['existing']);
    expect(result.current.config.month).toBe('2026-12');

    readOutcome = 'ok';
    act(() => { void result.current.refresh(); });
    await advance(0);
    expect(result.current.error).toBeNull();
  });

  it('is not presented as another month, and returns when the user goes back', async () => {
    const { result, rerender } = await setup();
    readOutcome = 502;
    rerender({ ...accountA, period: nov });
    expect(result.current.dataReady).toBe(false);
    await advance(RETRY_WINDOW_MS);
    expect(result.current.dataReady).toBe(false);
    expect(result.current.error).not.toBeNull();
    rerender(accountA);
    expect(result.current.dataReady).toBe(true);
    expect(result.current.txns).toHaveLength(1);
  });

  it('is still removed at once for another account or sign-out, even during an outage', async () => {
    const { result, rerender } = await setup();
    readOutcome = 502;
    act(() => { void result.current.refresh(); });
    await advance(0);
    rerender({ token: 'synthetic-b', user: 'b', period: dec });
    expect(result.current.txns).toEqual([]);
    expect(result.current.dataReady).toBe(false);
    rerender({ token: null, user: null, period: dec });
    await advance(0);
    const count = reads;
    await advance(RETRY_WINDOW_MS); // account A and B retries were cancelled
    expect(reads).toBe(count);
    expect(result.current).toMatchObject({ txns: [], error: null, reconnecting: false });
  });
});

describe('saving an entry', () => {
  const lunches = () => stored.filter((item) => item.note === 'Lunch');

  it('a lost reply is reported once, never repeated automatically, and saving again keeps one record', async () => {
    const { result } = await setup();
    nextWrites = ['lost-reply'];
    expect((await attempt(() => result.current.addTransaction(entry)))?.message).toMatch(/won't be added twice/i);
    await advance(RETRY_WINDOW_MS);
    expect(sent).toHaveLength(1);
    expect(result.current.txns.filter((item) => item.note === 'Lunch')).toHaveLength(1); // the reload shows the truth

    expect(await attempt(() => result.current.addTransaction(entry))).toBeNull();
    expect(sent).toHaveLength(2);
    expect(sent[1].id).toBe(sent[0].id);
    expect(lunches()).toHaveLength(1);
  });

  it('a request that never arrived is stored by saving again', async () => {
    const { result } = await setup();
    nextWrites = ['never-arrived'];
    expect(await attempt(() => result.current.addTransaction(entry))).not.toBeNull();
    expect(lunches()).toHaveLength(0);
    expect(await attempt(() => result.current.addTransaction(entry))).toBeNull();
    expect(lunches()).toHaveLength(1);
  });

  it('keeps the same id through several failures, including an expired session', async () => {
    const { result } = await setup();
    nextWrites = ['lost-reply', 401, 502];
    for (let i = 0; i < 3; i += 1) expect(await attempt(() => result.current.addTransaction(entry))).not.toBeNull();
    expect(await attempt(() => result.current.addTransaction(entry))).toBeNull();
    expect(new Set(sent.map((item) => item.id)).size).toBe(1);
    expect(lunches()).toHaveLength(1);
  });

  it('protects the entry when the session token was refreshed in between', async () => {
    const { result, rerender } = await setup();
    nextWrites = ['lost-reply'];
    await attempt(() => result.current.addTransaction(entry));
    rerender({ token: null, user: null, period: dec });
    rerender({ token: 'synthetic-a-refreshed', user: 'a', period: dec });
    await advance(0);
    expect(await attempt(() => result.current.addTransaction(entry))).toBeNull();
    expect(lunches()).toHaveLength(1);
  });

  it('changed details are not merged silently: the user is told, then can save a separate entry', async () => {
    const { result } = await setup();
    nextWrites = ['lost-reply'];
    await attempt(() => result.current.addTransaction(entry));
    const changed = { ...entry, amount: '130.00' };
    expect((await attempt(() => result.current.addTransaction(changed)))?.message).toMatch(/already saved/i);
    expect(lunches().map((item) => item.amount)).toEqual(['120.50']);
    expect(await attempt(() => result.current.addTransaction(changed))).toBeNull();
    expect(lunches().map((item) => item.amount)).toEqual(['120.50', '130.00']);
  });

  // Finding A of the Phase 1 review: the old id was reused for a genuine second purchase.
  it('a second identical purchase is added once the first is confirmed and its form closed', async () => {
    const { result } = await setup();
    nextWrites = ['lost-reply'];
    await attempt(() => result.current.addTransaction(entry)); // the reload shows it was saved
    act(() => result.current.closeEntryForm());
    await expect(attemptResult(() => result.current.addTransaction(entry))).resolves.toBe('added');
    expect(sent[1].id).not.toBe(sent[0].id);
    expect(lunches()).toHaveLength(2);
  });

  it('is never dropped silently when the first save could not be confirmed before closing', async () => {
    const { result } = await setup();
    nextWrites = ['lost-reply'];
    readOutcome = 502; // no reload can confirm it
    await attempt(() => result.current.addTransaction(entry));
    act(() => result.current.closeEntryForm());
    expect((await attempt(() => result.current.addTransaction(entry)))?.message).toMatch(/already saved, so nothing was added/i);
    expect(lunches()).toHaveLength(1);
    await expect(attemptResult(() => result.current.addTransaction(entry))).resolves.toBe('added');
    expect(lunches()).toHaveLength(2);
  });

  it('closing the form after a request that never arrived still stores the next entry once', async () => {
    const { result } = await setup();
    nextWrites = ['never-arrived'];
    await attempt(() => result.current.addTransaction(entry));
    act(() => result.current.closeEntryForm());
    await expect(attemptResult(() => result.current.addTransaction(entry))).resolves.toBe('added');
    expect(lunches()).toHaveLength(1);
  });

  it('saving again in the same form reports that nothing was added twice', async () => {
    const { result } = await setup();
    nextWrites = ['lost-reply'];
    await attempt(() => result.current.addTransaction(entry));
    await expect(attemptResult(() => result.current.addTransaction(entry))).resolves.toBe('already-saved');
    expect(lunches()).toHaveLength(1);
  });

  it('two deliberate identical entries are both kept', async () => {
    const { result } = await setup();
    await attempt(() => result.current.addTransaction(entry));
    await attempt(() => result.current.addTransaction(entry));
    expect(new Set(sent.map((item) => item.id)).size).toBe(2);
    expect(lunches()).toHaveLength(2);
  });

  it('never reuses one account\'s id for another account', async () => {
    const { result, rerender } = await setup();
    nextWrites = ['lost-reply'];
    await attempt(() => result.current.addTransaction(entry));
    rerender({ token: 'synthetic-b', user: 'b', period: dec });
    await advance(0);
    await attempt(() => result.current.addTransaction(entry));
    expect(sent[1].id).not.toBe(sent[0].id);
  });

  it.each(['hang', 502] as const)('a confirmed save returns promptly although its reload meets %s', async (failure) => {
    const { result } = await setup();
    readOutcome = failure;
    expect(await attempt(() => result.current.addTransaction(entry))).toBeNull();
    expect(result.current.txns.map((item) => item.id)).toEqual(['existing']); // kept meanwhile
    expect(lunches()).toHaveLength(1);
  });
});

it.each([
  ['edit', (h: ReturnType<typeof useTransactions>) => h.editTransaction('existing', { amount: '1.00' })],
  ['delete', (h: ReturnType<typeof useTransactions>) => h.removeTransaction('existing')],
])('an unconfirmed %s is sent once and the list is reloaded', async (_name, run) => {
  const { result } = await setup();
  nextWrites = ['lost-reply'];
  const before = vi.mocked(fetch).mock.calls.length;
  expect((await attempt(() => run(result.current)))?.message).toMatch(/couldn't confirm this change/i);
  await advance(RETRY_WINDOW_MS);
  const calls = vi.mocked(fetch).mock.calls.slice(before);
  expect(calls.filter(([, init]) => init?.method !== undefined)).toHaveLength(1);
  expect(calls.filter(([, init]) => init?.method === undefined)).toHaveLength(1);
});
