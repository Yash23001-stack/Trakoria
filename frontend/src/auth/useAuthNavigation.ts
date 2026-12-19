import { useCallback, useEffect, useState } from 'react';

export function useAuthNavigation() {
  const [pathname, setPathname] = useState(window.location.pathname);
  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const navigate = useCallback((path: string) => {
    if (path !== '/' && path !== '/auth/recovery') throw new Error('Unsupported auth destination.');
    window.history.replaceState(null, '', path);
    setPathname(path);
  }, []);
  return { pathname, navigate };
}
