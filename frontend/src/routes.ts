export type AppRoute = 'app' | 'auth-callback' | 'auth-recovery' | 'not-found';

/**
 * Map a browser path to a screen. Cloudflare's SPA fallback serves index.html
 * for every path, so unknown paths must be recognised here (BUG-021) instead of
 * silently rendering the app.
 */
export function resolveRoute(pathname: string): AppRoute {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  switch (path) {
    case '':
    case '/':
    case '/index.html':
      return 'app';
    case '/auth/callback':
      return 'auth-callback';
    case '/auth/recovery':
      return 'auth-recovery';
    default:
      return 'not-found';
  }
}
