import { useSyncExternalStore } from 'react';

/** What the user picked. "system" follows the device, also while the app is open. */
export type ThemeChoice = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'trakoria_theme';
const LIGHT_QUERY = '(prefers-color-scheme: light)';
/** The browser's own bar around the page; the same as --page in index.css. */
export const PAGE_COLOURS: Record<Theme, string> = { light: '#F1EEE6', dark: '#0B0D10' };

const asChoice = (value: unknown): ThemeChoice => (value === 'light' || value === 'dark' ? value : 'system');

function loadChoice(): ThemeChoice {
  try { return asChoice(localStorage.getItem(STORAGE_KEY)); } catch { return 'system'; }
}

function deviceQuery(): MediaQueryList | null {
  return typeof window.matchMedia === 'function' ? window.matchMedia(LIGHT_QUERY) : null;
}

const deviceTheme = (): Theme => (deviceQuery()?.matches ? 'light' : 'dark');

// One state for the whole page. Kept here too, so a choice still works when storage is denied.
let choice: ThemeChoice = loadChoice();
const listeners = new Set<() => void>();

const activeTheme = (): Theme => (choice === 'system' ? deviceTheme() : choice);

function apply(): void {
  const theme = activeTheme();
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', PAGE_COLOURS[theme]);
  listeners.forEach((listener) => listener());
}

export function setThemeChoice(next: ThemeChoice): void {
  choice = next;
  try { localStorage.setItem(STORAGE_KEY, next); } catch { /* Storage denied: the choice lasts until the page is closed. */ }
  apply();
}

/** Applies the saved choice and follows the device and other open tabs. Returns a function that stops it. */
export function startTheme(): () => void {
  choice = loadChoice();
  apply();
  const device = deviceQuery();
  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return; // null: everything was cleared
    choice = asChoice(event.newValue);
    apply();
  };
  // Safari before version 14 has no addEventListener here; it then follows the device after a reload.
  device?.addEventListener?.('change', apply);
  window.addEventListener('storage', onStorage);
  return () => {
    device?.removeEventListener?.('change', apply);
    window.removeEventListener('storage', onStorage);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useTheme(): { choice: ThemeChoice; theme: Theme } {
  return {
    choice: useSyncExternalStore(subscribe, () => choice),
    theme: useSyncExternalStore(subscribe, activeTheme),
  };
}
