import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

type Entry<View> = { view: View; scroll: number; opener: Element | null };

const DEPTH = 'trakoriaDepth';
const page = () => document.documentElement;

/**
 * Pages opened on top of a screen. Each one gets a browser history entry with the same address,
 * so the phone's Back button closes it instead of leaving the app. Closing returns to the same
 * scroll position and control.
 */
export function useViewStack<View>() {
  const [stack, setStack] = useState<readonly Entry<View>[]>([]);
  const previous = useRef<readonly Entry<View>[]>(stack);

  useEffect(() => {
    // After a reload the browser still remembers a depth, but nothing is open.
    if (window.history.state?.[DEPTH]) window.history.replaceState({ ...window.history.state, [DEPTH]: 0 }, '');
    const onPopState = (event: PopStateEvent) => {
      const depth = Number(event.state?.[DEPTH]) || 0;
      setStack((current) => (depth < current.length ? current.slice(0, depth) : current));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useLayoutEffect(() => {
    const before = previous.current;
    previous.current = stack;
    if (stack.length > before.length) page().scrollTop = 0;
    if (stack.length < before.length) {
      const closed = before[stack.length];
      page().scrollTop = closed.scroll;
      if (closed.opener instanceof HTMLElement && closed.opener.isConnected) closed.opener.focus({ preventScroll: true });
    }
  }, [stack]);

  const open = useCallback((view: View) => {
    const depth = stack.length + 1;
    window.history.pushState({ ...window.history.state, [DEPTH]: depth }, '');
    setStack([...stack, { view, scroll: page().scrollTop, opener: document.activeElement }]);
  }, [stack]);

  const back = useCallback(() => window.history.back(), []);

  /** For a change of screen: closes everything, or leaves only `view` open. */
  const reset = useCallback((view?: View) => {
    const keep = view === undefined ? 0 : 1;
    if (stack.length > keep) window.history.go(keep - stack.length);
    if (stack.length < keep) window.history.pushState({ ...window.history.state, [DEPTH]: keep }, '');
    const next = view === undefined ? [] : [{ view, scroll: 0, opener: null }];
    previous.current = next;
    setStack(next);
    page().scrollTop = 0;
  }, [stack]);

  return { views: stack.map(({ view }) => view), open, back, reset };
}
