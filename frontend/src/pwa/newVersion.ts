import { useEffect, useState } from 'react';

/** An installed app can stay open for days, so it checks when it is shown again. */
export const VERSION_CHECK_GAP_MS = 5 * 60_000;

function builtFiles(page: Document): string[] {
  return Array.from(page.querySelectorAll('script[src], link[rel="stylesheet"][href]'))
    .map((element) => element.getAttribute('src') ?? element.getAttribute('href') ?? '')
    .filter((path) => path.startsWith('/assets/'));
}

/** Built files carry a content hash in their name, so an unknown name means a new release. */
export function isNewVersion(publishedHtml: string, running: Document = document): boolean {
  const current = builtFiles(running);
  if (current.length === 0) return false;
  return builtFiles(new DOMParser().parseFromString(publishedHtml, 'text/html')).some((path) => !current.includes(path));
}

async function isUpdatePublished(): Promise<boolean> {
  try {
    const response = await fetch('/', { cache: 'no-store' });
    return response.ok && isNewVersion(await response.text());
  } catch {
    return false; // No connection: check again the next time the app is shown.
  }
}

/** True once a newer release is published. Never reloads by itself: someone may be typing an entry. */
export function useNewVersion(): boolean {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (available) return undefined;
    let active = true;
    let lastCheck = Date.now();
    const check = () => {
      if (document.visibilityState !== 'visible' || Date.now() - lastCheck < VERSION_CHECK_GAP_MS) return;
      lastCheck = Date.now();
      void isUpdatePublished().then((published) => { if (active && published) setAvailable(true); });
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
    };
  }, [available]);
  return available;
}
