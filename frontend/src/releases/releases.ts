import { APP_VERSION } from '../utils/feedback';
import history from './releases.json';

/**
 * Release history, newest first. To add a release, put an entry at the top of releases.json with the
 * version from package.json and "date": null. Set the date in the change that is released.
 * Only list what that release contains. Tests check the order, the version and the wording.
 */
export type Release = {
  /** Releases before v3.1.1 got their number afterwards, on 30 December 2026. */
  version: string;
  /** Release day, YYYY-MM-DD. Null until it is known; the page then shows no date. */
  date: string | null;
  new: string[];
  improved: string[];
  fixed: string[];
};

export const RELEASES: readonly Release[] = history;

const STORAGE_KEY = 'trakoria_seen_version';

/**
 * True when this device last showed another version. The first visit only remembers the
 * version: someone new has no "new" changes. Without storage there is never a mark.
 */
export function hasUnseenRelease(): boolean {
  try {
    const seen = localStorage.getItem(STORAGE_KEY);
    if (seen === null) localStorage.setItem(STORAGE_KEY, APP_VERSION);
    return seen !== null && seen !== APP_VERSION;
  } catch {
    return false;
  }
}

export function markReleaseSeen(): void {
  try { localStorage.setItem(STORAGE_KEY, APP_VERSION); } catch { /* Without storage there is no mark to clear. */ }
}
