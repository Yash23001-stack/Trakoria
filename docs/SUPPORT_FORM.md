# Support form (TTU-001, phase 1)

**State: on.** On 2026-12-28 the live site was seen to contain an access key, so the form is offered there. Earlier that day Web3Forms accepted one approved test request from `https://trakoria.pages.dev` (status 200, `success: true`). The owner confirmed that it arrived in the support inbox. Without an access key, Help & feedback says that sending is not available yet and offers share or copy, as before.

## How it works

`SupportForm.tsx` (form) > `utils/support.ts` (checks, list of sent fields) > `services/support.ts` (one request to Web3Forms) > Web3Forms > trakoria.support@gmail.com

The browser sends directly to Web3Forms. A route through our API was preferred but is not possible for free: [Web3Forms refuses servers without a paid plan](https://docs.web3forms.com/getting-started/troubleshooting.md), and [Render Free blocks the email ports](https://render.com/docs/free).

| Answer from Web3Forms | What the user sees |
|---|---|
| 200 with `success: true` | "Your request was sent to Trakoria support." |
| 4xx, or `success: false` | Not sent. Text kept; email or copy instead |
| 429 | Try again in about an hour, or email |
| Time-out (20 s), 5xx, unreadable | "Couldn't confirm". Text kept; email or copy instead |

Web3Forms accepting a request does not prove that the email reached the inbox. Check the inbox and its spam folder.

## Setting

| Name | Where | Value |
|---|---|---|
| `VITE_WEB3FORMS_ACCESS_KEY` | Cloudflare Pages, Production | The access key (a UUID). Empty or malformed: form off. A change needs a new build |

[Web3Forms states that the key is public](https://docs.web3forms.com/getting-started/faq.md): it only addresses our inbox. It becomes part of the built site, so it is **not a secret**. It is still kept out of the repository. It is never a reason to put a real secret in a `VITE_` setting.

`frontend/public/_headers` now allows `https://api.web3forms.com` in `connect-src`.

## What is sent

Category, subject, description, contact email if given, app version, browser and system names, time, and the access key. The account email is added only when the user taps "Use my account email".

Not sent: entries, amounts, budgets, account id, session or tokens. A test fixes the exact list. Users could still type such details; the notice above the form asks them not to.

## Privacy and retention, from Web3Forms' own documents (read 2026-12-28)

- Web3Forms is a product of Web3Creative, India. It uses servers in the United States and providers in several regions, so **requests leave India**.
- It stores each request and may store IP address, browser, time and referring address.
- **Retention is set to 7 days**, the shortest offered. The owner saved it and read it back on 2026-12-28; the default is three years. Web3Forms says deletion can take several more days, and that a changed setting applies to new requests only. The test request of 2026-12-28 may have been stored under the old setting: delete it in the dashboard.
- Requests marked as spam are kept for 30 days.
- Its policy (18 December 2026, read 2026-12-28) says the IP address and email address of a sender may go to CleanTalk and Akismet to stop spam. The provider list in the Privacy Policy says so.
- Copies in the Gmail inbox stay until deleted there.
- **Disclosure:** "Your data and privacy" (Help & feedback, and before sign-in) names Web3Forms, the Gmail inbox, the 7 days, processing outside India and IP addresses. The period is one constant, `SUPPORT_RETENTION` in `utils/support.ts`. **If the setting in Web3Forms changes, change it too.** A full privacy policy is a separate task.

## Limits and risks

- **Free addresses can be refused.** Web3Forms blocks some free platform subdomains without naming them. `trakoria.pages.dev` was accepted on 2026-12-28; that could change.
- Free plan: 250 requests a month, from its [pricing page](https://web3forms.com/pricing) as shown in search results on 2026-12-28; the page itself refused automated reading.
- Spam: Web3Forms checks every request and limits by IP address. Our form is only shown after sign-in and allows one request a minute per open app, but anyone who copies the public key can write to the inbox directly. Restricting the key to our site is a paid feature. If spam starts, create a new key.
- hCaptcha is available for free but loads third-party scripts and shares data with another company. Left out until spam is a real problem. The hidden-field trick is left out because Web3Forms calls it deprecated.
- No file attachments.

## Switching it on (owner)

1. Done 2026-12-28: `trakoria.pages.dev` was accepted on the free plan.
2. Done 2026-12-28: the owner created the key, and the test email arrived.
3. Done 2026-12-28: retention set to 7 days.
4. Privacy text built. Release it by merging `dev` into `main`, and check that the live app shows it.
5. Only then, in Cloudflare Pages add `VITE_WEB3FORMS_ACCESS_KEY` for **Production**, then deploy again.
6. Send one harmless test from the live app. It must arrive in the inbox. Mark it "Not spam" if needed and reply to check the contact address.
7. If anything fails, remove the setting and deploy again. The form disappears and share or copy returns.
