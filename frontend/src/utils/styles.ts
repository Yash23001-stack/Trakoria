/** One look for every button and field. Use these instead of writing the classes again. */
const BUTTON = 'inline-flex min-h-11 items-center justify-center rounded-md px-4 text-sm font-bold transition-colors disabled:opacity-60';

/** The main action. One in a form or dialog, always last. */
export const PRIMARY_BUTTON = `${BUTTON} bg-accent text-on-accent hover:bg-accent-hover`;
/** Cancel, Edit and every other action. */
export const SECONDARY_BUTTON = `${BUTTON} border border-line-strong text-ink hover:border-muted`;
/** Opens the question before something is deleted. */
export const DELETE_BUTTON = `${BUTTON} border border-danger-line text-danger hover:bg-danger-tint`;
/** Really deletes, or logs out. */
export const DANGER_BUTTON = `${BUTTON} bg-danger text-on-bright hover:opacity-90`;

/** The row under a form or dialog: Cancel, then the main action. Half the width each on phones. */
export const ACTIONS = 'flex justify-end gap-3 max-sm:*:flex-1';

/** Edit and Delete under an entry or budget: the same size, and half the width each on phones. */
export const ITEM_ACTIONS = 'flex justify-end gap-2 max-sm:*:flex-1 sm:*:w-24';

export const FIELD = 'h-11 w-full min-w-0 rounded-md border border-line-strong bg-field px-3 text-sm text-bright';
