/** What a tester sends. Built on the device and shown in full before it is shared; nothing is sent by itself. */
export type FeedbackKind = 'problem' | 'confusing' | 'idea';

export const FEEDBACK_KINDS: readonly { value: FeedbackKind; label: string; first: string; second: string }[] = [
  { value: 'problem', label: 'Something is broken', first: 'What did you try?', second: 'What happened instead?' },
  { value: 'confusing', label: 'Something is confusing', first: 'What were you trying to do?', second: 'What was confusing?' },
  { value: 'idea', label: 'I have an idea', first: 'What would you like to do?', second: 'How would it help you?' },
];

export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || 'local';
/** Optional and public: it is part of the built site. */
export const FEEDBACK_EMAIL: string = (import.meta.env.VITE_FEEDBACK_EMAIL || '').trim();

/** App version, device and browser only. No account, token, entry or amount. */
export function deviceDetails(): string {
  const installed = typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches;
  return [
    `App version: ${APP_VERSION} (${installed ? 'installed app' : 'browser'})`,
    `Screen: ${window.innerWidth} x ${window.innerHeight}`,
    `Browser: ${navigator.userAgent}`,
  ].join('\n');
}

export function feedbackText(kind: FeedbackKind, first: string, second: string): string {
  const { label, first: firstQuestion, second: secondQuestion } = FEEDBACK_KINDS.find(({ value }) => value === kind) ?? FEEDBACK_KINDS[0];
  return [
    `Trakoria beta feedback: ${label}`, '',
    firstQuestion, first.trim() || '-', '',
    secondQuestion, second.trim() || '-', '',
    deviceDetails(),
  ].join('\n');
}
