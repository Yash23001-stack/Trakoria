import { APP_VERSION } from './feedback';

export const SUPPORT_EMAIL = 'trakoria.support@gmail.com';
/** As shown in the Web3Forms form settings on 2026-12-28. Change both together: the privacy text repeats it. */
export const SUPPORT_RETENTION = '7 days';
export const SUPPORT_CATEGORIES = [
  'Bug Report', 'Account & Login', 'Transactions', 'Budgets', 'Data & Privacy', 'General Feedback', 'Other',
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number];

export const MAX_SUBJECT = 120;
export const MIN_DESCRIPTION = 10;
export const MAX_DESCRIPTION = 2000;
const MAX_EMAIL = 254;
const EMAIL_PATTERN = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;

export type SupportRequest = { category: SupportCategory; subject: string; description: string; email: string };
export type SupportErrors = Partial<Record<'subject' | 'description' | 'email', string>>;

export function checkSupportRequest({ subject, description, email }: SupportRequest): SupportErrors {
  const errors: SupportErrors = {};
  if (!subject.trim()) errors.subject = 'Enter a subject.';
  else if (subject.trim().length > MAX_SUBJECT) errors.subject = `Use at most ${MAX_SUBJECT} characters.`;
  const length = description.trim().length;
  if (length === 0) errors.description = 'Describe what you need help with.';
  else if (length < MIN_DESCRIPTION) errors.description = 'Add a few more words so we can help.';
  else if (length > MAX_DESCRIPTION) errors.description = `Use at most ${MAX_DESCRIPTION} characters. You have ${length}.`;
  const address = email.trim();
  if (address && (address.length > MAX_EMAIL || !EMAIL_PATTERN.test(address))) errors.email = 'Enter a valid email address, or leave it empty.';
  return errors;
}

/** Names only, not the full browser signature, which can identify a device model. */
export function browserAndSystem(agent: string = navigator.userAgent): { browser: string; system: string } {
  const find = (rules: readonly (readonly [RegExp, string])[]) => {
    for (const [pattern, name] of rules) {
      const match = pattern.exec(agent);
      if (match) return match[1] ? `${name} ${match[1]}` : name;
    }
    return 'Unknown';
  };
  return {
    // Order matters: most browsers also name Chrome or Safari.
    browser: find([
      [/Edg(?:A|iOS)?\/(\d+)/, 'Edge'], [/OPR\/(\d+)/, 'Opera'], [/SamsungBrowser\/(\d+)/, 'Samsung Internet'],
      [/(?:Firefox|FxiOS)\/(\d+)/, 'Firefox'], [/(?:Chrome|CriOS)\/(\d+)/, 'Chrome'], [/Version\/(\d+).*Safari/, 'Safari'],
    ]),
    system: find([
      [/Android (\d+)/, 'Android'], [/Android/, 'Android'], [/(?:iPhone|iPad).*? OS (\d+)/, 'iOS'],
      [/Windows/, 'Windows'], [/Mac OS X/, 'macOS'], [/CrOS/, 'ChromeOS'], [/Linux/, 'Linux'],
    ]),
  };
}

/** Everything that leaves the device, apart from the form's public key. Never add account or financial data here. */
export function supportFields(request: SupportRequest, now: Date = new Date()): Record<string, string> {
  const { browser, system } = browserAndSystem();
  const email = request.email.trim();
  return {
    subject: `[Trakoria] ${request.category}: ${request.subject.trim().replace(/\s+/g, ' ')}`,
    from_name: 'Trakoria support form',
    ...(email ? { email } : {}),
    category: request.category,
    message: request.description.trim(),
    app_version: APP_VERSION,
    browser,
    operating_system: system,
    sent_at: now.toISOString(),
  };
}

/** The same request as text, for copying or emailing when the form cannot send it. */
export function supportText(request: SupportRequest): string {
  const { subject, email, message, app_version: version, browser, operating_system: system } = supportFields(request);
  return [subject, '', message, '', ...(email ? [`Reply to: ${email}`] : []), `App version: ${version}`, `Browser: ${browser}, ${system}`].join('\n');
}
