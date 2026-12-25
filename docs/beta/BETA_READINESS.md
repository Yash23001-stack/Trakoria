# Private beta: readiness and plan

Assessed on 2026-12-25 on `dev` over `d93cbcc`, by reading the code and walking through the real site and API as a new made-up user at 375 px. The hosting migration is paused; its work stays in `trials/edge-api/`.

## Verdict

**Not ready to invite today. Ready after the release (`docs/release/2026-12-RC6.md`) and the four owner checks below.** The core works and accounts are isolated. The blockers were about sign-up, missing backups, misleading first figures and having no way to report problems.

## Critical blockers

| # | Blocker | State |
|---|---|---|
| 1 | **Email sign-up does not work for testers unless a custom email sender is set up.** The live project requires confirmation by email, and Supabase's built-in sender only delivers to the project's own team, 2 messages an hour. Password reset has the same limit | Beta uses **Google sign-in only**. The app now explains what to do instead of showing nothing (BUG-043). **Owner check 1** |
| 2 | **No backups.** Losing the database would lose everything | **Done:** first backup of the hosted project made and test-restored on 2026-12-25. Repeat at least twice a week |
| 3 | **New budgets ignored earlier spending this month.** A tester with ₹650 spent saw "4% used, on pace" (BUG-045) | Fixed on dev |
| 4 | **No explanation of who can see the data, and no way to report a problem** | Built on dev: privacy facts before sign-in, and Help & feedback |

## Owner checks before inviting

1. Sign in on https://trakoria.pages.dev with a Google account that **never used Trakoria and is not yours**. If Google refuses, set the app to "In production" under Google Cloud > Google Auth Platform > Audience.
2. Run the first backup: `docs/BACKUP_AND_RESTORE.md`.
3. After the release, send yourself one report from **More > Help & feedback** on your phone.
4. In the installed app: add, edit and delete an entry, then sign out and in.

## Assessment

| Area | State | Notes |
|---|---|---|
| Add, edit, delete, categories | Good | Duplicate protection and clear save errors exist |
| First use | Good on paper | Overview guides the first two steps; Help explains the terms. Real testers decide |
| Loading and error messages | Good | Technical wording replaced |
| Android | Good | Install and offline confirmed by the owner |
| iPhone | **Unknown** | Never tested on a device. Field text is now large enough to avoid Safari's zoom |
| Search and filters | Good | Search covers one month at a time |
| Budgets and overspending | Good after BUG-045 | |
| Insights | Good | Compares equal parts of two months |
| Isolation between users | **Verified** | Reading, changing, deleting and planting records of another user all fail on a real local database. Hosted rules audited on 2026-12-25 |
| Lost data risks | See below | |
| First opening after a pause | Slow | Up to a minute (BUG-030). Testers are told |

**Remaining risks of lost data:** entries since the last backup; deletions cannot be undone; an export cannot be loaded back; reloading the page after an unclear save forgets its id, so check the list first; deleting a user in Supabase deletes all their entries.

## Top 5 improvements

**All five were built and tested on dev on 2026-12-25.** "Custom range..." was removed, because the calendar already picks a day and the list holds one month.

1. **First steps on Overview** for an empty account: add an expense, add a budget, see Insights.
2. **Remove or finish "Custom range..."**, and keep future entries out of "Last 7 days" (BUG-046).
3. **Comfortable phone use:** Edit and Delete are 17 px high and side by side (BUG-048); text fields of 16 px stop the iPhone zoom (BUG-049).
4. **One tap, one delete:** a quick double tap sends the request twice (BUG-047).
5. **Plain words** instead of "Authenticating Stream...", "Auth Callback" and "Cancel Esc" on phones.

## Plan

| Milestone | Content | Done when |
|---|---|---|
| **1. Safe to invite** | The blockers above | **Built and tested on dev.** Then released, and the owner checks pass |
| **2. Easier first day** | The top 5. **Built and tested on dev** | A person who never saw the app adds an expense and a budget without help |
| **3. First 2 or 3 testers** | Invite, one Android and one iPhone at least | All sign in and save; one week without wrong or lost data |
| **4. All 5 to 10** | Invite the rest; feedback form after weeks 1 and 2 | Forms collected |
| **5. Decide from evidence** | Fix what two or more testers report | Owner picks the next work, including whether slow openings justify new hosting |

**Until milestone 5:** no new large features, no migration, no redesign.

**Stop inviting and pause the beta if** figures are wrong, entries disappear, or anyone sees another person's data.
