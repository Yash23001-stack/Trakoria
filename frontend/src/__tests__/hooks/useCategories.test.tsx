import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useCategories } from '../../hooks/useCategories';
import { deferred } from '../../test/auth-fixtures';
import type { Category } from '../../utils/categories';

const item = (name: string, extra: Partial<Category> = {}): Category => ({ id: name, name, type: 'expense', is_default: false, hidden: false, ...extra });
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
let lists: Record<string, () => Promise<unknown>>;
let writes: { method: string; url: string; body: unknown }[];
let answerWrite: () => unknown;

beforeEach(() => {
  writes = []; answerWrite = () => ok({ category: item('gym') });
  lists = { a: async () => ok({ categories: [item('food', { is_default: true })], editable: true }) };
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: { method?: string; body?: string; headers: Record<string, string> }) => {
    if (init.method) { writes.push({ method: init.method, url, body: JSON.parse(init.body ?? 'null') }); return answerWrite(); }
    return lists[init.headers.Authorization.replace('Bearer ', '')]();
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

type Props = { token?: string; user?: string };
const setup = (initial: Props = { token: 'a', user: 'user-a' }) => {
  const onRenamed = vi.fn();
  return { onRenamed, ...renderHook(({ token, user }: Props) => useCategories(token, user, onRenamed), { initialProps: initial }) };
};
const names = (store: ReturnType<typeof useCategories>) => store.categories?.map((category) => category.name) ?? null;

it('loads, adds, renames and hides', async () => {
  const { result, onRenamed } = setup();
  expect(result.current.status).toBe('loading');
  await waitFor(() => expect(result.current.status).toBe('ready'));
  await act(async () => { expect(await result.current.add(' Gym ', 'expense')).toBe('gym'); });
  expect(names(result.current)).toEqual(['food', 'gym']);
  expect(onRenamed).not.toHaveBeenCalled();

  answerWrite = () => ok({ category: { ...item('fitness'), id: 'gym' } });
  await act(async () => { await result.current.rename('gym', 'Fitness'); });
  expect(names(result.current)).toEqual(['food', 'fitness']);
  expect(onRenamed).toHaveBeenCalledTimes(1);

  answerWrite = () => ok({ category: item('food', { hidden: true }) });
  await act(async () => { await result.current.setHidden('food', true); });
  expect(result.current.categories?.find((category) => category.id === 'food')?.hidden).toBe(true);
  expect(writes.map(({ method, body }) => [method, body])).toEqual([
    ['POST', { name: ' Gym ', type: 'expense' }], ['PATCH', { name: 'Fitness' }], ['PATCH', { hidden: true }]]);
});

it.each([[409, /already have 50/i], [422, /cannot be used/i], [502, /couldn't confirm/i]])(
  'a refused addition (%s) changes nothing and is sent once', async (status, message) => {
    const { result } = setup();
    await waitFor(() => expect(result.current.status).toBe('ready'));
    answerWrite = () => ({ ok: false, status });
    await expect(result.current.add('Gym', 'expense')).rejects.toThrow(message);
    expect(names(result.current)).toEqual(['food']);
    expect(writes).toHaveLength(1);
  });

it('never shows one user the categories of another, even when answers arrive late', async () => {
  const slowA = deferred<unknown>();
  const write = deferred<unknown>();
  const { result, rerender } = setup();
  await waitFor(() => expect(result.current.status).toBe('ready'));
  answerWrite = () => write.promise;
  let adding!: Promise<string>;
  act(() => { adding = result.current.add('Secret of A', 'expense'); });
  lists.b = async () => ok({ categories: [item('of b')], editable: true });
  rerender({ token: 'b', user: 'user-b' });
  expect(result.current.categories).toBeNull();
  await waitFor(() => expect(names(result.current)).toEqual(['of b']));
  await act(async () => { write.resolve(ok({ category: item('secret of a') })); await adding; });
  expect(names(result.current)).toEqual(['of b']);

  lists.a2 = () => slowA.promise;
  rerender({ token: 'a2', user: 'user-a' });
  rerender({ token: undefined, user: undefined });
  await act(async () => { slowA.resolve(ok({ categories: [item('late')], editable: true })); });
  expect(result.current.categories).toBeNull();
});

it('keeps the list while a renewed token of the same user reloads it, and if that fails', async () => {
  const { result, rerender } = setup();
  await waitFor(() => expect(result.current.status).toBe('ready'));
  lists.a2 = async () => ({ ok: false, status: 500 });
  rerender({ token: 'a2', user: 'user-a' });
  expect(names(result.current)).toEqual(['food']);
  await act(async () => { await Promise.resolve(); });
  expect(result.current).toMatchObject({ status: 'ready', editable: true });
});

it('reports an unavailable list and loads it on request', async () => {
  const good = lists.a;
  lists.a = async () => ({ ok: false, status: 404 }); // an API without this route
  const { result } = setup();
  await waitFor(() => expect(result.current.status).toBe('unavailable'));
  expect(result.current).toMatchObject({ categories: null, editable: false });
  lists.a = good;
  act(() => result.current.reload());
  expect(result.current.status).toBe('loading');
  await waitFor(() => expect(result.current.status).toBe('ready'));
});
