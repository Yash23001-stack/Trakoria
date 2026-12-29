import type { User } from '@supabase/supabase-js';

/**
 * Supabase does not say whether a Google sign-in created the account, and its dates cannot tell:
 * someone who leaves at the question would look like an existing user the next time. So the answer
 * itself is kept with the account, in user_metadata. The user could edit it there; it is their own
 * statement, like the box, and never decides what data they may reach.
 */
const CONFIRMED_KEY = 'age_18_confirmed_at';

/** Accounts created before this are existing accounts and are not asked. Keep it at or before the release of this rule. */
const ASKED_SINCE = Date.parse('2026-12-29T00:00:00Z');

export const ageConfirmation = () => ({ [CONFIRMED_KEY]: new Date().toISOString() });

/** An account whose date cannot be read is asked. */
export function needsAgeConfirmation(user: Pick<User, 'created_at' | 'user_metadata'>): boolean {
  const existing = Date.parse(user.created_at) < ASKED_SINCE;
  return !existing && !user.user_metadata?.[CONFIRMED_KEY];
}
