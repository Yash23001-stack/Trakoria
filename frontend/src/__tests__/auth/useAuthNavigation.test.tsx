import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useAuthNavigation } from '../../auth/useAuthNavigation';

beforeEach(() => window.history.replaceState(null, '', '/auth/callback?code=synthetic'));

it('updates reactive route state and clears callback parameters without reloading', () => {
  const { result } = renderHook(useAuthNavigation);
  act(() => result.current.navigate('/'));
  expect(result.current.pathname).toBe('/');
  expect(window.location.pathname).toBe('/');
  expect(window.location.search).toBe('');
  act(() => result.current.navigate('/auth/recovery'));
  expect(result.current.pathname).toBe('/auth/recovery');
});

it('tracks browser history events and removes its listener on unmount', () => {
  const add = vi.spyOn(window, 'addEventListener');
  const remove = vi.spyOn(window, 'removeEventListener');
  const { result, unmount } = renderHook(useAuthNavigation);
  const listener = add.mock.calls.find(([event]) => event === 'popstate')?.[1];
  act(() => {
    window.history.replaceState(null, '', '/auth/recovery');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(result.current.pathname).toBe('/auth/recovery');
  unmount();
  expect(remove).toHaveBeenCalledWith('popstate', listener);
  add.mockRestore(); remove.mockRestore();
});

it('accepts only the two intended internal auth destinations', () => {
  const { result } = renderHook(useAuthNavigation);
  expect(() => result.current.navigate('https://untrusted.invalid')).toThrow(/unsupported/i);
  expect(window.location.pathname).toBe('/auth/callback');
});
