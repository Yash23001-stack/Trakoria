import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Close a modal dialog with the Escape key while `active`.
 * Ignores an Escape that something inside already handled (preventDefault),
 * e.g. an open FilterDropdown, so one key press closes one layer.
 */
export function useEscapeToClose(active: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  // Keep the newest callback without re-subscribing; updated after render, not during it.
  useLayoutEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    if (!active) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [active]);
}
