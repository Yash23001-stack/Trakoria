# Trakoria v3.1.1: pre-release QA audit

- Date: 29 December 2026
- Commit tested: `4bfbfa8c1fc4742f88756b91aa6d2f0db6210ee1` (branch `dev`, equal to `origin/dev`)
- Worktree: `C:\Yash Personal\Trakoria-worktrees\integration`, clean before the audit
- Application code changed by this audit: none

**Limit on independence.** The auditor is an AI model of the same kind that wrote much of this code, and it had saved project notes. All results below were produced again for this audit, but this does not replace a review by another person.

**This audit describes `4bfbfa8`. Section 8 has the final review after the corrections and replaces the recommendation in sections 1 and 7.**

## 1. Executive summary

**Overall status:** the main flows work and the user-isolation tests passed. Two budget figures are wrong in specific situations, and five items on the release checklist are still open.

**Recommendation: READY AFTER SPECIFIED FIXES.** v3.1.1 should not be released as it stands. The required fixes are in section 7.

**Critical risks**

1. **Overlapping monthly budgets count the same spending twice** (QA-01, P1). The Overview can say a user overspent by an amount that is not real.
2. **Budget forecasts can be far too high** (QA-02, P1) when a weekly, yearly or custom budget has a later-dated expense in another month.
3. **The 18+ statements are not accurate for every new account** (QA-04, P2).
4. **The release checklist verdict is NO-GO.** Its five blockers were not closed by this audit.

No P0 defect was found. Hosted production, real Google sign-in and real email were not tested.

| Severity | Confirmed defects |
|---|---|
| P0 | 0 |
| P1 | 2 |
| P2 | 2 |
| P3 | 4 |

## 2. Test results

A FAIL means that at least one confirmed defect affects the area. It does not mean that the whole area is broken.

| Area | Status | Evidence | Notes |
|---|---|---|---|
| Authentication | FAIL | Browser run against a local mock of Supabase | Main flows pass. BUG-053 is fixed for finished requests but remains while a request is running (QA-05). Real Google sign-in and email: NOT TESTED |
| Themes | PASS | Browser run, contrast measured in both themes | Light, Dark and System work, persist and follow device changes. The theme attribute was right from the first `<body>`; this was observed in the page, not on video |
| Preview isolation | PASS | Browser run with a real session stored, network log, mock database compared | No real data shown, nothing sent. QA-07 is a Preview defect but does not affect isolation |
| What's New | FAIL | Browser run, version files compared | Page, links and versions work. One published sentence is inaccurate (QA-04). The release date is still empty |
| Privacy & Trust | FAIL | Text compared with code and network traffic, provider pages read | The 18+ wording is inaccurate (QA-04). Legal compliance was not assessed |
| Dashboard calculations | FAIL | 6,000 random cases, hand-calculated cases, browser run | Totals and outside-budget spending are right. QA-01, QA-02 and QA-03 affect budget figures |
| Regression | PASS | 801 frontend tests, 531 backend tests, browser run | No regression found in the flows tested. 4 live-Supabase tests: NOT TESTED |

### What was checked in each area

**Authentication**
- Passed: field validation; clearing of validation, age and server errors when switching to Sign Up or Forgot password; age box required for sign-up by email and for Google on the Sign Up tab; email, password, tab and box kept after opening a policy page and going back; confirmation message; forgot-password flow with a neutral answer; show/hide password; session kept after reload; sign-out clears the token.
- Passed: 14 keyboard stops on the form, in order, each with a visible outline.
- Passed: the Google request uses provider `google`, returns to our own `/auth/callback` and asks for no extra permissions. The request was intercepted; no Google account was used.

**Themes**
- Passed: a saved choice wins over the device setting; System follows a live change, including the browser bar colour; a bad stored value falls back to System.
- Passed: text contrast is at least 4.5:1 (3:1 for large text) on seven app screens, the add dialog and six public pages in both themes. The only fainter text is disabled future days in the calendar (1.70 to 2.43).

**Preview isolation**
- Passed: with a real session stored, Preview showed none of that user's entries or email. It offers no export, support or password controls.
- Passed: after adding, editing and deleting an entry, adding and deleting a budget, and changing month, currency and theme, all requests were GET requests to our own site and the mock database was unchanged. Only `trakoria_theme` changed in browser storage.
- Passed: refresh, browser Back, leaving to the real account and returning. A visitor without an account gets no access to one.
- Not separately checked: browser Forward inside Preview.

**What's New and version**
- `package.json`, `package-lock.json`, `releases.json` and the screen all say 3.1.1.
- `releases.json` has no date for 3.1.1. Set it on release day.

**Privacy and legal**

| Type | Statement |
|---|---|
| Verified in the implementation | The four legal pages open without sign-in and contact only our own site. Operator, support email and date appear on each |
| Verified in the implementation | Browser storage keys match the policy. External hosts in the code match the provider list |
| Verified in the implementation | The support form sends category, message, email, app version, browser, operating system and time. It sends no account or entry data |
| Verified in the implementation | No beta or private-test wording is visible to users |
| Claim in provider documentation | Supabase Free: logs kept 1 day, no automatic backups. Built-in email goes only to project team members |
| Claim in provider documentation | Render Hobby: logs kept 7 days. `ap-southeast-2` is Sydney |
| Not verified | Web3Forms privacy page and the PIB press release dates (both sites refused automated access). Actual hosted regions and plans |
| Unresolved legal decision | Whether the notice, consent wording, age rule and transfers outside India meet the law. This needs a qualified person |

**Dashboard calculations**
- 6,000 random cases, 925 with overlapping budgets: the server agrees with a separate model written for this audit. No spending disappears, and spending outside budgets is right. Preview gives the same figures.
- The separate model followed the documented rule that overlapping budgets are added up. Agreement therefore shows that the rule is implemented as documented, not that the rule suits users. See QA-01.
- Monthly case of BUG-052 passed: rent dated the 28th, viewed on the 10th, is not multiplied.
- Passed: leap years (2000, 2028, 2100 as a non-leap year), last day of the month, future month, zero budget, and sums in paise.

**Regression**
- Hand calculation matched: 50,000 income minus 13,301 expenses gives +36,699.
- Passed: add, edit and delete for income, expenses and budgets; own category added and used; invalid amounts refused; empty and future months; Help topics; CSV contains all of the user's rows and nobody else's.
- Passed: user A deleting user B's entry gets 404; a forged token gets 401.
- Passed: no horizontal overflow at 320, 375, 768, 1280 and 1920 px on nine public pages, seven app screens and the add dialog.
- Passed: the service worker registers, and the offline page appears when the server is unreachable.
- Insights: checked only that the screen loads and shows its daily average. Its charts were not compared with a calculation.
- Not tested: hiding a category.

## 3. Defect register

The severity follows the rubric in the audit brief, which rates incorrect financial calculations as P1. The project's own tracker rated BUG-051 and BUG-052 as P2.

### P1

#### QA-01: Overlapping monthly budgets count the same spending twice

- **Feature:** Overview, monthly budget summary
- **Files:** `backend/accounting/budget_periods.py:176`, `frontend/src/utils/cashFlow.ts`, `frontend/src/pages/DashboardPage.tsx`
- **Steps:**
  1. Create two monthly Food budgets for the same month: ₹1,000 and ₹500.
  2. Add a Food expense of ₹800 and a Travel expense of ₹500.
  3. Open Overview.
- **Expected:** spending within budgets is not more than ₹800, and there is no claim of overspending by an amount that was never spent.
- **Actual:** "Spent within budgets ₹1,600", although all expenses are ₹1,300. It says "Over by ₹100" and "You also spent ₹100 more than your monthly budgets allow".
- **Evidence:** ![False overspending](PRE_RELEASE_QA_v3.1.1/defect-overlap-false-overspend.png)
- **Context:** adding up both budgets was an owner decision of 19 December 2026, and a small note says totals may be counted twice. The main message still states the wrong amount as fact. The outside-budget figure (₹500) is right.
- **Recommended correction:** count each expense once in the combined figure, or prevent overlapping budgets for the same category. At the least, do not show the overspending message when budgets overlap.

#### QA-02: Forecast multiplies later-dated spending that is in another month

- **Feature:** Budgets, "At this rate you would spend about…"
- **Files:** `frontend/src/utils/budgetPace.ts:71` and `:81`, `frontend/src/components/BudgetManager.tsx`
- **Steps:**
  1. On 29 December, create a weekly Bills budget of ₹20,000 (28 December to 3 January).
  2. Add ₹200 dated today and ₹12,000 dated 2 January.
  3. Open Budgets for December.
- **Expected:** about ₹12,700. The ₹12,000 is counted once, and only the ₹200 is projected.
- **Actual:** "about ₹42,700" and "Over budget pace".
- **Evidence:** ![Weekly forecast](PRE_RELEASE_QA_v3.1.1/defect-weekly-projection.png) A unit probe with a yearly budget gave ₹1,15,732 instead of ₹20,902.
- **Cause:** the calculation receives only the entries of the month on screen, so it cannot see that the later expense is in the future.
- **Context:** the tracker records this limit under BUG-052. The screen does not mention it.
- **Recommended correction:** give the calculation all entries in the budget's own period, or have the server return the later-dated amount. Until then, hide the forecast when the period extends beyond the month on screen.

### P2

#### QA-03: A monthly budget that starts mid-month is judged against the whole month

- **Feature:** Budgets, pace message
- **File:** `frontend/src/utils/budgetPace.ts:55`
- **Steps:** use a monthly budget of ₹3,000 that starts on the 20th, with ₹2,000 spent by the 24th.
- **Expected:** pace based on the days since the budget started, about ₹4,800, which is over budget.
- **Actual:** ₹2,583 and "stay within budget".
- **Evidence:** unit probe only. It was not repeated in the browser.
- **Context:** the code documents this as the intended rule, but the result can wrongly reassure the user.
- **Recommended correction:** use the budget's start date for its first month, or say on the card that the whole month is used.

#### QA-04: Statements about the 18+ confirmation are not accurate for every new account

- **Feature:** What's New, Privacy Policy, Google sign-in
- **Files:** `frontend/src/releases/releases.json:18`, `frontend/src/legal/privacyPolicy.ts:69`, `frontend/src/components/auth/AuthPanel.tsx`
- **Steps:** open the Sign In tab and choose "Continue with Google" without any earlier account.
- **Expected:** either the confirmation is asked, or the texts say when it is not.
- **Actual:** the Google request starts without a confirmation box; only a sentence is shown. What's New says "New accounts confirm that they are for someone aged 18 or over."
- **Evidence:** the outgoing request was observed. That Google sign-in then creates an account is recorded in `docs/PRIVACY_AND_DATA_FLOWS.md`; it was not tested with a real Google account.
- **Recommended correction:** ask new Google users to confirm before they first use the app, or correct both texts.

### P3

#### QA-05: A late sign-in error appears on the Sign Up form (rest of BUG-053)

- **File:** `frontend/src/components/auth/AuthPanel.tsx:50` and `:113`
- **Steps:** submit a wrong password on a slow connection, then switch to Sign Up before the answer arrives.
- **Expected:** the error is dropped or stays with Sign In.
- **Actual:** "Invalid login credentials" appears on Sign Up.
- **Evidence:** ![Late error](PRE_RELEASE_QA_v3.1.1/defect-late-error-on-signup.png)
- **Recommended correction:** ignore answers that belong to a form no longer shown, or disable the tabs during a request.

#### QA-06: In-app Back needs two clicks after browser Back and Forward

- **File:** `frontend/src/hooks/useViewStack.ts:22`
- **Steps:** open a policy or Help page, press browser Back, press browser Forward, open a page again, then click the in-app Back.
- **Expected:** Forward reopens the page, and Back works on the first click.
- **Actual:** Forward shows nothing, and the first Back click does nothing.
- **Evidence:** repeated on the sign-in page and in signed-in Help.
- **Recommended correction:** store which page is open in the history entry and restore it on Forward.

#### QA-07: In Preview, an entry saved without a date disappears

- **Files:** `frontend/src/pages/DashboardPage.tsx:848-858`, `frontend/src/preview/usePreviewStore.ts`
- **Steps:** in Preview, edit an entry, clear the date and save.
- **Expected:** a message that a date is needed.
- **Actual:** the entry saves and vanishes from the list. In the real app the server refuses it, but only says "Unable to update transaction".
- **Evidence:** ![Preview entry without a date](PRE_RELEASE_QA_v3.1.1/defect-preview-empty-date.png)
- **Recommended correction:** check for an empty date in the edit dialog, which fixes both cases.

#### QA-08: Small click target and a console warning

- **Files:** `frontend/src/pages/DashboardPage.tsx` (Overview, "Manage →"), `frontend/public/_headers:13`
- **Steps:** open Overview at 768 px or wider; open the browser console on any page.
- **Expected:** a target at least 24 px high, and no warnings.
- **Actual:** the link is 17 px high. The browser warns about the outdated `interest-cohort` setting.
- **Evidence:** measured in the browser; console log.
- **Recommended correction:** add padding to the link and remove `interest-cohort`.

## 4. Security and privacy observations

**Verified risks**

- Release checklist blocker 1 (repository content) is still open at the tested commit. See the checklist.
- A note that starts with `=` is exported to CSV unchanged, so a spreadsheet program may treat it as a formula. The data is the user's own, so the risk is low.
- The 18+ answer is not stored, so it cannot be shown later that a user gave it.

**Verified protections**

- The 45 local PostgreSQL tests passed, including user isolation, private categories and repeated requests. They use the project's SQL on a local server, not the hosted database.
- Cross-user deletion and a forged token were refused by the real backend.

**Recommendations, not confirmed vulnerabilities**

- `npm audit --omit=dev` reports two high findings: `dompurify` through `jspdf`, and `es-toolkit` through `recharts`. Only unused components import these packages, and neither name searched for (`DOMPurify`, `recharts`) is in the built bundle. Remove the unused components and packages.
- Escape a leading `=`, `+`, `-` or `@` in CSV text fields.
- The operator can technically read users' entries. The policy says so; keep that statement.

## 5. Commands and test evidence

Frontend commands ran in `frontend/` or in a scratch copy of the same commit.

| Command | Result |
|---|---|
| `npx vitest run --shard=1/3 --maxWorkers=2` (also `2/3`, `3/3`) | 801 passed (181 + 245 + 375) |
| `npx tsc --noEmit -p tsconfig.json` | Exit 0 |
| `npx eslint .` | Exit 0 |
| `npx vite build --outDir <scratch>` | Built. Warning: main script 596 kB, above 500 kB |
| `npm audit --omit=dev` | 2 high, see section 4 |
| `python -B -m pytest backend/tests -q -p no:cacheprovider --ignore=backend/tests/test_supabase_rls_integration.py --ignore=backend/tests/test_secure_financial_local_integration.py` | 486 passed, 45 skipped |
| The 45 skipped tests with `TRAKORIA_RUN_LOCAL_POSTGRES_TESTS=1`, PostgreSQL 18, temporary local servers | 45 passed (backup 4, default categories 3, repeated requests 8, user categories 23, isolation 7) |

**Browser setup:** headless Chrome with an empty profile, the production build, the real FastAPI backend and a local mock of Supabase with synthetic users. The content security policy was the one in `_headers`, except that `connect-src` pointed to the local servers. The mock replaces Supabase's own sign-in and database rules, so this run does not test them.

**Corrected test scripts:** several first failures were errors in the audit's own scripts, such as a check that expected different letter case. They were fixed and run again. None is reported as a defect.

**Test-only additions:** the mock, scripts and probes stayed in a temporary folder outside the repository. Only this report and its screenshots were added to the worktree.

### NOT TESTED

- The live site, hosted Supabase and its access rules, Render and Cloudflare
- The 4 tests in the two excluded live-Supabase modules, which need a local Supabase stack
- Real Google sign-in, including a stranger's account
- Real email for confirmation and password reset
- Real delivery of a support message, and whether the live site has the Web3Forms key. The What's New note on "Contact support" is therefore not verified live
- Safari, Firefox, iOS, Android and real phones. Small screens were simulated
- The app installed as a PWA
- Screen readers

## 6. Screenshots

All data shown is synthetic. The four defect screenshots are in section 3.

| Screen | File |
|---|---|
| Sign in, dark | [auth-signin-1280-dark.png](PRE_RELEASE_QA_v3.1.1/auth-signin-1280-dark.png) |
| Sign up, light | [auth-signup-1280-light.png](PRE_RELEASE_QA_v3.1.1/auth-signup-1280-light.png) |
| Overview, light | [app-overview-1280-light.png](PRE_RELEASE_QA_v3.1.1/app-overview-1280-light.png) |
| Overview, dark | [app-overview-1280-dark.png](PRE_RELEASE_QA_v3.1.1/app-overview-1280-dark.png) |
| Overview, 375 px | [w375-app-overview.png](PRE_RELEASE_QA_v3.1.1/w375-app-overview.png) |
| Preview | [preview-1280-dark.png](PRE_RELEASE_QA_v3.1.1/preview-1280-dark.png) |
| Preview, 320 px | [w320-preview.png](PRE_RELEASE_QA_v3.1.1/w320-preview.png) |
| What's New | [whats-new-1280-dark.png](PRE_RELEASE_QA_v3.1.1/whats-new-1280-dark.png) |
| Privacy Policy | [legal-privacy-1280-dark.png](PRE_RELEASE_QA_v3.1.1/legal-privacy-1280-dark.png) |
| Offline page | [pwa-offline.png](PRE_RELEASE_QA_v3.1.1/pwa-offline.png) |
| Support form | [support-form.png](PRE_RELEASE_QA_v3.1.1/support-form.png) |

## 7. Release recommendation

**READY AFTER SPECIFIED FIXES**

Nothing found needs a redesign, and no data exposure between users was found. The wrong budget figures and the open checklist items still have to be dealt with before a public release.

**Required before release**

1. Fix QA-01 and QA-02, or have the owner accept each one in writing and make the limit clear on screen.
2. Correct the 18+ statements or the Google flow (QA-04).
3. Close the five blockers in `docs/release/v3.1.1-RELEASE-CHECKLIST.md`:
   - repository content
   - email delivery for public sign-up and password reset
   - Google sign-in tested by someone outside the project
   - legal review
   - a fresh backup
4. Set the release date in `releases.json`.
5. After deployment, test sign-up, sign-in, password reset, adding an entry and the support form on the live site.

**Can follow later:** QA-03 and QA-05 to QA-08. QA-03 is best fixed together with QA-02, because both are in the same file.

Run the affected tests again after any fix. This report covers only the commit named at the top.

## 8. Final review after the corrections

29 December 2026, `dev` over `4bfbfa8` with uncommitted changes. Synthetic data, headless Chrome, the real backend and a local stand-in for Supabase and Google.

**READY AFTER SPECIFIED MANUAL CHECKS**

| Item | Status | Evidence |
|---|---|---|
| QA-01 | Fixed | 1,000 + 500 with 800 spent: 800 used, 700 left, no "Over by" |
| QA-02 | Fixed | Weekly 20,000 with 200 today and 12,000 on 2 January: "stay within budget", 12,000 named as later |
| QA-03 | Fixed | Budget from 20 December, 2,000 of 3,000, browser clock on 24 December: about 4,800, over pace |
| QA-04 | Fixed; requires manual verification with real Google | New account asked once, no data requested before the answer; asked again after leaving; existing account never asked. [Screen](PRE_RELEASE_QA_v3.1.1/rc-age-gate-375-light.png) |
| QA-05 | Fixed | Slow failed sign-in: the form stays, the error does not move |
| QA-06 | Still open, non-blocking | Reproduced again |
| QA-07 | Fixed | Empty date refused, entry kept |
| QA-08 | Still open, non-blocking | Cosmetic, unchanged |

**Found in this review and fixed:** with the API that is live today, the new site would still have shown double-counted totals and forecasts that are too high. It now counts the totals itself and shows no forecast it cannot calculate.

**The new tests were tested:** each of nine corrections in the site was removed in a copy, and a test failed each time. The same holds for the two backend corrections.

| Check | Result |
|---|---|
| Frontend, complete, three parallel parts | 838 passed (203 + 260 + 375) |
| Backend, complete without PostgreSQL | 496 passed, 45 skipped |
| Those 45 on throwaway local PostgreSQL servers | 45 passed (backup 4, categories 3, repeated saves 8, own categories 23, isolation 7) |
| 6,000 random budget cases against an independent model | API, preview and forecasts agree |
| TypeScript, ESLint, production build, `git diff --check` | exit 0 |
| New and old site with new and old API | See the release checklist |

**Not run:** the live site, real Google, real email, a real phone, Safari, Firefox, a screen reader, and the 4 tests that need a local Supabase stack.

**Before release:** the open blockers in `docs/release/v3.1.1-RELEASE-CHECKLIST.md`: email delivery to the public, Google with a new account, legal review, a fresh backup. Then the date in `releases.json`, and the live checks after deployment.
