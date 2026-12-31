# Privacy and data flows (TTU-001, phase 3)

Checked on 2026-12-28 and again on 2026-12-29 against `dev` at `b0f4f3f` and the live site, which does not have these pages yet. This is an engineering record, not legal advice. **A lawyer should review the policies before a public release.**

The policy texts live in one place, `frontend/src/legal/`, and are shown at `/legal/privacy`, `/legal/dpdp-notice`, `/legal/terms` and `/legal/security`. Do not copy them here. When a service, stored field or retention setting changes, update `providers.ts` and the texts in the same change.

## Data flows

```text
Browser
  |-- page and files ------------> Cloudflare Pages
  |-- sign-in, session ----------> Supabase Auth (Sydney) <--> Google, if chosen
  |-- user's token + entries ----> Vercel, FastAPI (Render as backup) --> Supabase REST --> PostgreSQL + RLS (Sydney)
  |-- support request -----------> Web3Forms --> Gmail inbox
Owner's computer <-- manual database copies -- Supabase
```

| Service | Receives | Stores | Where | Retention | Role | Evidence |
|---|---|---|---|---|---|---|
| Cloudflare Pages | IP, browser, pages requested; browser reports on failed connections | Traffic data | Worldwide; mainly US and EEA | No fixed period stated | Processor for traffic, controller for some data | Live headers (`Server`, `Nel`); its policy |
| Supabase Auth and PostgreSQL | Email, password, Google profile, IP, browser, all entries | Yes | **AWS `ap-southeast-2`, Sydney** | Until deleted; service logs 1 day on Free | Processor | Code; migration 001; public address of the database host looked up in AWS's published ranges |
| Vercel (from the switch on) | Everything viewed or saved, token, IP, browser | No entries; logs, traffic data | Singapore (`sin1`, seen in its answers); US company | Logs 1 hour on Hobby; other traffic data not stated | **Not a processor under its DPA:** that covers Pro and Enterprise only. General terms apply; AI training is on by default and must be switched off | Its [terms](https://vercel.com/legal/terms), [DPA](https://vercel.com/legal/dpa), [privacy notice](https://vercel.com/legal/privacy-notice), read 2026-12-31 |
| Render (backup) | Everything viewed or saved, token, IP | No entries; logs | Singapore (recorded by the owner, **not verified from outside**); US company | Logs 7 days on Hobby | Processor | Code; its documentation |
| Google sign-in | That the person signs in to Trakoria | Its own records | Worldwide | Set by Google | Independent service (our reading) | `signInWithGoogle` asks for no extra scopes; Supabase source: email, name, picture, id |
| Web3Forms | Support request, app version, browser, system, IP | Yes | India; AWS, Hetzner, Cloudflare | 7 days (owner's setting) plus a few days; spam 30 days | Processor | Code; its policy of 18 December 2026 |
| Gmail | Support request | Yes | Worldwide | Until deleted by hand | Independent service (our reading) | Owner confirmed delivery |

**Not used:** Telegram (removed 2026-12-19, not in the live code), analytics, advertising, error tracking, outside fonts. The content policy in `_headers` blocks other addresses; a test ties that list to the provider list.

**On the device:** Supabase session, `trakoria_display`, `trakoria_first_steps_hidden`, `trakoria_theme` (System, Light or Dark), `trakoria_seen_version` (last release notes opened); the `__cf_bm` cookie on `supabase.co`, seen in a live answer.

**Logs:** our messages hold method, table, status and error type. Uvicorn's own request log, if left on at Render, holds an IP address and the address requested, which can include record ids and the month.

**Deletion:** deleting a user in Supabase also deletes their categories, transactions and budgets (`on delete cascade`). Manual database copies, Gmail and Web3Forms are separate.

## Unverified

- Render's region, and whether its request log is on.
- Whether each provider's data processing terms bind a free plan without a signature.
- Whether Supabase uses its built-in email sender. If a mail service is ever connected, it is a new provider.
- Whether Supabase keeps its audit log in the database.
- Cloudflare's updated policy takes effect on 15 January 2027: read it again then.

## Law in India

| Status | What | Source |
|---|---|---|
| **In force** since November 2025 | DPDP Act s. 1(2), 2, 18-26, 35, 38-43, 44(1), 44(3); Rules 1, 2, 17-21 | G.S.R. 843(E) and 846(E), dated 13 November 2025 |
| **In force** since 13 November 2026 | Consent managers: s. 6(9), 27(1)(d), Rule 4. Not relevant to Trakoria | [PIB, 14 November 2026](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2336151), read directly |
| **Scheduled for 13 May 2027** | Notice, consent, duties, user rights, children, transfers, complaints, penalties: s. 3-5, 6(1)-(8), 6(10), 7-17, 27 (rest), 28-34, 36, 37, 44(2); Rules 3, 5-16, 22, 23 | Same PIB release for the date; G.S.R. 843(E) for the sections |
| **In force until then** | IT Act s. 43A and the SPDI Rules 2011 (G.S.R. 313(E)): policy, consent, named Grievance Officer, answer within one month. They bind a "body corporate", which includes a sole proprietorship in commercial or professional activity. **Whether they bind this free beta is an open legal question** | Act and Rules text |
| **Recommended practice, offered now** | Access, correction, deletion and complaint by email; telling users about a breach; provider list | Our choice |

- A shorter timetable was discussed in the press in 2025 and 2026. No notification of it was found, but the Gazette itself could not be searched.
- **Prepare before 13 May 2027:** consent with proof and equally easy withdrawal; notice to existing users (s. 5(2)); other languages; answers within 90 days at most; breach report to the Board within 72 hours; checking parents' consent or keeping under-18s out; and Rule 8(3), which requires some data and logs to be kept for at least one year and may limit immediate deletion.
- **Read directly on 2026-12-29, on the ministry's site:** [timeline, G.S.R. 843(E)](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf); [Rules, G.S.R. 846(E)](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), rules 1 to 10 and 12 to 16; [corrigendum, G.S.R. 892(E)](https://www.meity.gov.in/static/uploads/2025/12/3c7ebbae0e5456f493f486e6845df86b.pdf), wording only; [the Act](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf), s. 2(a) to (n) and s. 8; the PIB release. The notification says "eighteen months from the date of publication"; the date 13 May 2027 is stated by the PIB release.
- **Read only as copies on other sites:** the rest of the Act, the IT Act and the SPDI Rules.
- **Children:** s. 2(f) defines a child as a person under eighteen. Rule 10 requires a parent's verifiable consent before a child's data is processed. Neither sets a minimum age for every service. Trakoria's 18+ rule is the owner's choice.
- **Rule 14(3):** the period for answering grievances must be published and be at most ninety days. **Rule 9:** a contact for questions must be published. **Rule 8(3):** personal data and logs are kept for at least one year, "even if X deletes her account" in the Rules' own example.

Provider sources: [Supabase DPA](https://supabase.com/legal/dpa), [regions](https://supabase.com/docs/guides/platform/regions), [pricing](https://supabase.com/pricing); [Render logs](https://render.com/docs/logging), [DPA](https://render.com/dpa); [Cloudflare privacy](https://www.cloudflare.com/privacypolicy/), [DPA](https://www.cloudflare.com/cloudflare-customer-dpa/); [Web3Forms privacy](https://web3forms.com/privacy); [Google privacy](https://policies.google.com/privacy).

## Consent and age

**Today:** the sign-in page links the four documents and says to read them. It records nothing about them.

**Age:** a new user confirms "I am at least 18 years old" before the app opens. The answer is kept with the account as `age_18_confirmed_at` (a time) in Supabase's `user_metadata`. No migration.
- **Sign Up tab:** the box is needed before email sign-up and before Google opens.
- **Google on Sign In:** can create an account, and nobody can know beforehand. So a new account sees one question after Google, and no account data is requested before the answer. Someone who leaves is asked again next time.
- **Existing accounts** (created before 29 December 2026) are not asked. The rule is in `frontend/src/auth/ageConfirmation.ts`.
- **Limits:** Supabase creates the account (email, name, picture link) before the question. It is the user's own statement: they can change `user_metadata`, and the API and database do not check it. A direct call to Supabase or the API therefore skips it. New users who start Google from Sign Up answer twice.
- **Stronger, not built, needs a migration and approval:** a table only the server can write, checked by the API and the database rules. It would prove more and stop direct calls. It needs a decision about existing accounts, a backup and its own release.

**Proposed, not built. Needs the owner's approval:**

| Moment | What is shown | Required? |
|---|---|---|
| First sign-in, and once for existing users | Box 1: "I accept the Terms of Use" | Yes |
| Same screen | Box 2: "I have read the Privacy Policy and the DPDP Notice" (acknowledgement, not consent) | Yes |
| Same screen | Separate consent to store entries for tracking and budgets, with data and purpose named | Legal review decides |
| Only if such a use is ever added | One box per optional purpose, such as news by email. Unticked, and refusing changes nothing | No |

- One screen after sign-in covers email and Google, because Google sign-in skips the sign-up form.
- **Record:** a new table with user, document, version, choice and time; users can add and read only their own rows. It needs a migration.
- **Withdrawal:** a switch in Settings for each optional purpose. Withdrawing consent to store entries leads to export and account deletion.
- **For existing users:** they keep access to export and log out before choosing.

## Decisions

Decided by the owner on 2026-12-29: operator and privacy contact Yash Bhandare, an individual; 18 and over; the support email is the privacy contact.

Still open. The documents state today's facts instead of a promise. Recommendations and release effect: `docs/release/v3.1.1-RELEASE-CHECKLIST.md`.
