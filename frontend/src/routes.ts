export type AppRoute = 'app' | 'preview' | 'whats-new' | 'auth-callback' | 'auth-recovery' | 'not-found';

/** The app with the sign-up form already open. */
export const SIGN_UP_PATH = '/signup';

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
    case SIGN_UP_PATH:
      return 'app';
    case '/preview':
      return 'preview';
    case '/whats-new':
      return 'whats-new';
    case '/auth/callback':
      return 'auth-callback';
    case '/auth/recovery':
      return 'auth-recovery';
    default:
      return 'not-found';
  }
}
