// T-013 Phase 1: each failure gets its true meaning, and writes are sent exactly once.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createSecureBudget, createSecureTransaction, deleteSecureBudget, deleteSecureTransaction,
  fetchSecureDashboardData, updateSecureBudget, updateSecureTransaction,
} from '../../services/api';
import { isTemporaryFailure, isUnconfirmedWrite } from '../../services/http';
import { isTemporaryIdentityFailure, requestIdentity } from '../../services/identity';

const entry = { type: 'expense' as const, category: 'food', amount: '1.00', date: '2026-12-24', note: '' };
const budget = { category: 'food', amount: '1.00', period: 'monthly' as const, start_date: '2026-12-01' };
const reply = (status: number) => vi.fn().mockResolvedValue({ ok: false, status });
const failureOf = async (run: () => Promise<unknown>, fetchMock: ReturnType<typeof vi.fn>) => {
  vi.stubGlobal('fetch', fetchMock);
  return run().then(() => { throw new Error('expected a failure'); }, (error) => error);
};
const load = () => fetchSecureDashboardData('synthetic-token');

afterEach(() => vi.unstubAllGlobals());

describe('reads', () => {
  it.each([429, 502, 503, 504])('HTTP %s is temporary and never called an expired session', async (status) => {
    const error = await failureOf(load, reply(status));
    expect(error).toMatchObject({ failure: 'unavailable', status });
    expect(isTemporaryFailure(error)).toBe(true);
    expect(error.message).not.toMatch(/session|sign in/i);
  });

  it.each([
    ['a dropped connection', vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))],
    ['a timeout', vi.fn().mockRejectedValue(new DOMException('synthetic', 'TimeoutError'))],
    ['an unreadable body', vi.fn().mockResolvedValue({ ok: true, json: () => Promise.reject(new SyntaxError('synthetic')) })],
  ])('%s is temporary and hides the internal message', async (_label, fetchMock) => {
    const error = await failureOf(load, fetchMock);
    expect(isTemporaryFailure(error)).toBe(true);
    expect(error.message).not.toMatch(/fetch|synthetic/i);
  });

  it('only HTTP 401 means the session expired', async () => {
    const error = await failureOf(load, reply(401));
    expect(error).toMatchObject({ failure: 'session-expired', message: expect.stringMatching(/session has expired/i) });
    expect(isTemporaryFailure(error)).toBe(false);
  });

  it.each([400, 403, 404, 422, 500])('HTTP %s is not retryable', async (status) => {
    expect(isTemporaryFailure(await failureOf(load, reply(status)))).toBe(false);
  });
});

describe('writes', () => {
  const writes: [string, () => Promise<unknown>][] = [
    ['add transaction', () => createSecureTransaction('synthetic-token', entry)],
    ['edit transaction', () => updateSecureTransaction('synthetic-token', 't1', { amount: '2.00' })],
    ['delete transaction', () => deleteSecureTransaction('synthetic-token', 't1')],
    ['add budget', () => createSecureBudget('synthetic-token', budget)],
    ['edit budget', () => updateSecureBudget('synthetic-token', 'b1', budget)],
    ['delete budget', () => deleteSecureBudget('synthetic-token', 'b1')],
  ];
  it.each(writes)('%s is sent once and reported as unconfirmed after a 502 or lost connection', async (_name, run) => {
    for (const fetchMock of [reply(502), vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))]) {
      const error = await failureOf(run, fetchMock);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(isUnconfirmedWrite(error)).toBe(true);
      expect(error.message).toMatch(/couldn't confirm/i);
    }
  });

  it('a refused write is definite, not unconfirmed', async () => {
    for (const status of [401, 403, 404, 409, 422]) {
      expect(isUnconfirmedWrite(await failureOf(writes[0][1], reply(status)))).toBe(false);
    }
  });

  it('names a duplicate budget instead of reporting an outage', async () => {
    expect((await failureOf(writes[3][1], reply(409))).message).toMatch(/budget .* already exists/i);
  });
});

// Finding B of the Phase 1 review: a lapsed access token is not a rejected sign-in.
describe('HTTP 401 meanings', () => {
  const unauthorized = (json: () => Promise<unknown>) => vi.fn().mockResolvedValue({ ok: false, status: 401, json });
  const lapsed = () => unauthorized(async () => ({ detail: 'Token has expired.' }));
  const identity = () => requestIdentity('http://127.0.0.1:8000/api/auth/me', 'synthetic');

  it('a lapsed token is a pending renewal for reads, writes and the account check', async () => {
    for (const run of [load, () => createSecureTransaction('synthetic-token', entry)]) {
      const error = await failureOf(run, lapsed());
      expect(error).toMatchObject({ failure: 'renewal-pending', status: 401 });
      expect(error.message).toMatch(/being renewed/i);
      expect(error.message).not.toMatch(/expired|sign in again/i);
      expect(isUnconfirmedWrite(error)).toBe(false); // the API refused it, so nothing was stored
    }
    const error = await failureOf(identity, lapsed());
    expect(error.kind).toBe('unavailable');
    expect(isTemporaryIdentityFailure(error)).toBe(false); // the same token is not worth repeating
  });

  it.each([
    ['a rejected token', async () => ({ detail: 'Token is invalid.' })],
    ['a missing token', async () => ({ detail: 'Missing bearer authentication token.' })],
    ['an unreadable answer', async () => { throw new SyntaxError('synthetic'); }],
    ['an empty answer', async () => null],
  ])('%s is still an actual rejection', async (_label, json) => {
    expect(await failureOf(load, unauthorized(json))).toMatchObject({ failure: 'session-expired' });
    expect(await failureOf(identity, unauthorized(json))).toMatchObject({ kind: 'invalid-session' });
  });
});
