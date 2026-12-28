import { supportFields, type SupportRequest } from '../utils/support';

/**
 * Sends support requests through Web3Forms, straight from the browser: its free plan
 * refuses servers. The access key only addresses our inbox and is public by design,
 * so it is not a secret, but it is configured, never committed. See docs/SUPPORT_FORM.md.
 */
export const SUPPORT_ENDPOINT = 'https://api.web3forms.com/submit';
export const SUPPORT_TIMEOUT_MS = 20_000;
/** One request a minute per open app. The provider limits by address and filters spam. */
export const SUPPORT_GAP_MS = 60_000;

const KEY_PATTERN = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * - accepted: the provider confirmed that it took the request
 * - too-soon: not sent, another request was sent less than a minute ago
 * - limited, rejected: the provider refused it, so nothing was delivered
 * - unconfirmed: no usable answer; it may or may not have arrived
 */
export type SupportOutcome = 'accepted' | 'too-soon' | 'limited' | 'rejected' | 'unconfirmed';

function accessKey(): string {
  const key = String(import.meta.env.VITE_WEB3FORMS_ACCESS_KEY ?? '').trim();
  return KEY_PATTERN.test(key) ? key : '';
}

/** False until the owner has configured the provider; the form is then not offered. */
export function isSupportConfigured(): boolean {
  return accessKey() !== '';
}

// Kept here, not in the form, so leaving and reopening the screen cannot send twice.
let lastSent = -Infinity;

export function resetSupportForTests(): void {
  lastSent = -Infinity;
}

export async function sendSupportRequest(request: SupportRequest): Promise<SupportOutcome> {
  const key = accessKey();
  if (!key) throw new Error('Support is not configured.');
  if (Date.now() - lastSent < SUPPORT_GAP_MS) return 'too-soon';
  lastSent = Date.now();
  let status = 0;
  let outcome: SupportOutcome = 'unconfirmed';
  try {
    const response = await fetch(SUPPORT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ access_key: key, ...supportFields(request) }),
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(SUPPORT_TIMEOUT_MS),
    });
    status = response.status;
    if (status === 429) outcome = 'limited';
    else if (status >= 400 && status < 500) outcome = 'rejected';
    else if (status === 200) {
      const body: unknown = await response.json();
      const success = typeof body === 'object' && body !== null ? (body as { success?: unknown }).success : undefined;
      if (success === true) outcome = 'accepted';
      else if (success === false) outcome = 'rejected';
    }
  } catch {
    // No answer, or an unreadable one: stays unconfirmed.
  }
  if (outcome !== 'accepted') {
    // Result and status only: never the message, the address or the provider's text.
    console.warn('Support request not confirmed', outcome, status);
  }
  if (outcome === 'rejected') lastSent = -Infinity; // refused for certain: a corrected request may follow at once
  return outcome;
}
