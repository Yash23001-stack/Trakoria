# Trakoria progress - 2026-12-25

**Branch:** `dev` at `e0114e9`  **Released:** `main` at `2f9b227` (pull request 8)  **Pushed:** yes, except this report and its related document updates

## 1. Summary

Today Trakoria became more reliable, got better Insights and Settings, gained user-made categories, and became an app you can install on Android. There were two releases: RC5, and then the installable app (T-014 step 1). The owner installed the app on a real Android phone, and the offline message worked in aeroplane mode. The main open problem is the free API host, which still sleeps after 15 minutes (BUG-030).

## 2. What changed

| Area | Change | Why | Commits |
|---|---|---|---|
| Saving | Genuine repeat purchases are kept; saving again after an unclear result does not duplicate | Correct figures (BUG-034) | `428ecc7` |
| Sign-in | A renewal in progress is no longer called an expired session, and keeps the screen and a half-typed entry | Fewer false sign-outs (BUG-033, BUG-035) | `428ecc7`, `82faa14` |
| Saving | A failed save is shown even after its form was closed | No silent loss (BUG-036) | `b9d4872` |
| Phone menu | Data and Insights are reachable under More; unused export code removed | They could not be reached on phones (BUG-028, BUG-029) | `07334d8` |
| Insights, Settings, look | Real comparisons and charts, working settings, usable search, correct category lists | Several items did nothing or were wrong (BUG-037 to BUG-039) | `3eb340c` |
| Categories | Add, rename and hide your own categories | Owner request (charter D7) | `9e603f8`, `91d1ba7`, `c45d9ad` |
| Default categories | Tests for accounts that had none | Prevents a repeat of BUG-031 | `d1bfb88` |
| Privacy | API answers are marked "do not store", in the API and the site | Browsers were free to keep copies of figures (BUG-040) | `d285010` |
| Mobile app | Icon A, install details, offline screen, offline notice, update notice | T-014 step 1 | `ad59368` |
| Documents | RC5 notes, migration steps, mobile handover, log and bug tracker | Record of the work | `a38e0e0`, `cd2ed12`, `33184a9`, `e2d2661`, `001e9f3`, `e0114e9` |

## 3. How the mobile app works

- **Install:** a manifest gives Android the name, icons, colours and full-screen opening.
- **Offline:** a small service worker (`frontend/public/sw.js`) answers only when a page cannot load. The offline page is inside that file, so no browser cache is used and it cannot store figures.
- **Connection lost while open:** a notice appears and the screen stays.
- **Updates:** when the app is shown again, at most every 5 minutes, it checks for a new release and offers "Update". It never reloads by itself.
- **On the phone:** the sign-in session and display settings stay in browser storage, as before. Files the user exports are saved where the user chooses.

## 4. Why it matters

- Trakoria can be used from the home screen at no cost, without an app store.
- Unclear or failed saves are much less likely to cause duplicates or missing entries.
- Figures are not kept in the browser's cache on a shared or lost phone.

## 5. Decisions made by the owner

- Build user-made categories now, and apply migration 004 to the hosted database.
- Start mobile work (T-014) although T-013 is still on hold.
- Icon A: a T with a green cursor. App name: "Trakoria".
- Test phone: Android. A plain offline screen is enough for now.
- Free services only. The owner runs all Git commands, database changes and releases.

## 6. Open problems

| Item | State |
|---|---|
| BUG-030: the free API host sleeps after 15 minutes, so the first visit can take up to a minute or longer | OPEN; next task |
| T-013 production stabilization | HOLD because of BUG-030 |
| Backups of the hosted database | None; needed before a public launch |
| Account deletion, privacy policy, monitoring, automated CI | Not built |
| Reloading the page after an unclear save forgets its id, so a second save could duplicate it | Known limit |

## 7. Verification

**Automated checks, run again on `e0114e9`**

| Check | Result |
|---|---|
| Frontend tests | 454 passed |
| Backend tests | 477 passed, 38 skipped (opt-in database tests) |
| Database contract tests | 121 passed |
| Lint, types, build | PASS |

**On the owner's Android phone (reported by the owner)**

| Check | Result |
|---|---|
| Install the app and look through its features | PASS |
| "You're offline" message in aeroplane mode | PASS |

**Live site and API, checked from outside after the release**

| Check | Result |
|---|---|
| Site serves the new build; service worker and manifest have the right type and are checked on every visit | PASS |
| API reports revision `2f9b227` | PASS |
| API answers carry `Cache-Control: no-store`; a request without a token gets 401 | PASS |

**Earlier today:** migration 004 was applied by the owner and the hosted security audit passed. Saving, server failures, sign-in renewal and categories were tested signed in, with the site and API on the owner's computer and the hosted database. Test entries were deleted. The opt-in tests on a throwaway PostgreSQL server passed (34) before RC5; no database code changed since.

**Not run or not confirmed**

- Email sign-in and Google sign-in inside the installed app.
- Add, edit and delete an entry inside the installed app.
- Try again after aeroplane mode, and the update notice, on a real phone. Both passed in desktop Chrome.
- First visit after 15 idle minutes on the live site.
- Adding a brand-new category on the hosted project.
- iPhone.

## 8. Next steps

1. Owner: in the installed app from https://trakoria.pages.dev, sign in with email and with Google, then add, edit and delete one test entry.
2. Owner: open the app after 15 idle minutes and note how long it takes.
3. T-014 step 2: plan and trial a free API host without the 15-minute sleep, beside the current API and with synthetic data. Cloudflare Workers Free is the leading candidate, not an approved move.
4. Review T-013 again once the API is reliable.
5. Plan backups and restore (T-016).

More detail: the entries for 2026-12-25 in `DEVELOPMENT_LOG.md`, `docs/qa/BUG_TRACKER.md` and `docs/release/2026-12-RC5.md`.
