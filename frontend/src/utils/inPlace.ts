import type { MouseEvent } from 'react';

/** Opens a link inside the app on a plain click; Ctrl, Shift and similar clicks stay with the browser. */
export const inPlace = (open?: () => void) => (event: MouseEvent) => {
  if (!open || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  open();
};
