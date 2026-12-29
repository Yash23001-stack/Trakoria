import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import earlyScript from '../../../public/theme.js?raw';

let light: boolean;
let changed: Set<() => void>;
let stop: (() => void) | undefined;

/** The device switches between light and dark. */
const setDevice = (next: boolean) => act(() => { light = next; changed.forEach((listener) => listener()); });
const shown = () => document.documentElement.dataset.theme;
const bar = () => document.querySelector('meta[name="theme-color"]')!.getAttribute('content');

/** As after opening or reloading the page: nothing is kept but the browser's storage. */
async function open() {
  stop?.();
  vi.resetModules();
  delete document.documentElement.dataset.theme;
  const theme = await import('../../utils/theme');
  stop = theme.startTheme();
  return theme;
}
function denyStorage() {
  const denied = () => { throw new DOMException('denied', 'SecurityError'); };
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(denied);
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(denied);
}

beforeEach(() => {
  light = false;
  changed = new Set();
  localStorage.clear();
  document.head.innerHTML = '<meta name="theme-color" content="#0B0D10">';
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query === '(prefers-color-scheme: light)' && light; },
    addEventListener: (_: string, listener: () => void) => changed.add(listener),
    removeEventListener: (_: string, listener: () => void) => changed.delete(listener),
  }));
});
afterEach(() => {
  stop?.();
  stop = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.head.innerHTML = '';
  delete document.documentElement.dataset.theme;
});

describe('theme', () => {
  it('follows the device by default, also while the app is open', async () => {
    await open();
    expect(shown()).toBe('dark');
    setDevice(true);
    expect(shown()).toBe('light');
    expect(bar()).toBe('#F1EEE6');
    setDevice(false);
    expect(shown()).toBe('dark');
    expect(bar()).toBe('#0B0D10');
  });

  it.each(['light', 'dark'] as const)('%s stays, whatever the device does, and after a reload', async (choice) => {
    (await open()).setThemeChoice(choice);
    for (const device of [true, false]) { setDevice(device); expect(shown()).toBe(choice); }
    light = choice === 'dark';
    await open();
    expect(shown()).toBe(choice);
  });

  it('works without browser storage for as long as the page is open', async () => {
    denyStorage();
    const theme = await open();
    expect(shown()).toBe('dark');
    theme.setThemeChoice('light');
    expect(shown()).toBe('light');
  });

  it('works in a browser that cannot report its preference', async () => {
    vi.stubGlobal('matchMedia', undefined);
    await open();
    expect(shown()).toBe('dark');
  });

  it('ignores a damaged saved value', async () => {
    localStorage.setItem('trakoria_theme', '{"x":1}');
    light = true;
    await open();
    expect(shown()).toBe('light');
  });

  it('follows a change made in another tab', async () => {
    await open();
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'trakoria_theme', newValue: 'light' })); });
    expect(shown()).toBe('light');
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: 'dark' })); });
    expect(shown()).toBe('light');
  });

  it('stops following when it is stopped', async () => {
    await open();
    stop!();
    expect(changed.size).toBe(0);
  });
});

describe('the script that runs before the first paint', () => {
  const cases = [null, 'system', 'light', 'dark', 'damaged'].flatMap((saved) => [true, false].map((device) => [saved, device] as const));
  it.each(cases)('agrees with the app: saved %s, light device %s', async (saved, device) => {
    if (saved) localStorage.setItem('trakoria_theme', saved);
    light = device;
    new Function(earlyScript)();
    const early = [shown(), bar()];
    expect(early[0]).toMatch(/^(light|dark)$/);
    await open();
    expect([shown(), bar()]).toEqual(early);
  });

  it('does not fail when storage is denied or the preference is unknown', () => {
    denyStorage();
    light = true;
    new Function(earlyScript)();
    expect(shown()).toBe('light');
    vi.stubGlobal('matchMedia', undefined);
    new Function(earlyScript)();
    expect(shown()).toBe('dark');
  });
});

it('Settings > Appearance offers the three choices and explains the current one', async () => {
  await open();
  const { default: AppearanceSettings } = await import('../../pages/dashboard/AppearanceSettings');
  const user = userEvent.setup();
  const view = render(<AppearanceSettings />);
  expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('value'))).toEqual(['system', 'light', 'dark']);
  expect(screen.getByRole('radio', { name: 'System' })).toBeChecked();
  expect(screen.getByText(/your device is set to dark now/i)).toBeInTheDocument();
  setDevice(true);
  expect(screen.getByText(/your device is set to light now/i)).toBeInTheDocument();
  await user.click(screen.getByRole('radio', { name: 'Dark' }));
  expect(shown()).toBe('dark');
  expect(screen.getByText(/always dark/i)).toBeInTheDocument();
  await user.keyboard('{ArrowLeft}');
  expect(shown()).toBe('light');
  expect(localStorage.getItem('trakoria_theme')).toBe('light');
  view.unmount();
});
