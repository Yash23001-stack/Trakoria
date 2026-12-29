import { useEffect } from 'react';

/**
 * Keeps the current screen out of search results. Unknown and sign-in return addresses are served
 * the home page's HTML, so its canonical address is taken out as well.
 */
export function useNoIndex(active: boolean): void {
  useEffect(() => {
    if (!active) return undefined;
    const canonical = document.head.querySelector('link[rel="canonical"]');
    canonical?.remove();
    const robots = document.createElement('meta');
    robots.name = 'robots';
    robots.content = 'noindex';
    document.head.append(robots);
    return () => {
      robots.remove();
      if (canonical) document.head.append(canonical);
    };
  }, [active]);
}
