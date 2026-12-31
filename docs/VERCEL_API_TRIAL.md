# API trial on Vercel (BUG-030)

Written 2026-12-31 on `dev` over `110f8cc`. Deployed by the owner the same day at `https://trakoria.vercel.app` (`385ea96`). **The live site uses Vercel since 2026-12-31, 10:13 UTC (v3.1.3). Owner's decision, 2026-12-31: use Vercel, knowing the finding below.**

Why: Render's free server sleeps after 15 minutes, and its edge sometimes answers `429` instead of waking it. Nobody can sign in then.

Vercel was ruled out earlier because its free plan is for personal, non-commercial use. The owner asked for this trial on 2026-12-31. Trakoria is free and has no ads, but **ask Vercel to confirm that it fits before the switch**. Charging money would need a paid plan.

## Privacy finding (2026-12-31)

Read in Vercel's own [terms](https://vercel.com/legal/terms) (sections 3 and 4), [data processing addendum](https://vercel.com/legal/dpa) and [March 2026 notice](https://vercel.com/changelog/updates-to-terms-of-service-march-2026):

- On Hobby, AI training with customer content is **on by default**. It can be switched off: Team Settings > Data Preferences. It then applies from that moment. The notice names code, build data and total traffic figures, not the contents of requests; the terms define content broadly, including data that is transmitted.
- With training off, the terms still let Vercel use content to improve its services. Hobby users cannot refuse that.
- The data processing addendum covers Pro and Enterprise. **Hobby is not included.**
- Vercel may stop a Hobby project without notice.

The Privacy Policy now says this openly, and says that AI training is switched off. **That sentence is only true after the owner has switched it off.** No user's entries went through Vercel before the switch.

## What is in the repository

| File | Use |
|---|---|
| `backend/index.py` | Start file that Vercel looks for. Render ignores it |
| `backend/vercel.json` | Singapore (as Render today), deploys only `main`, leaves tests out |
| `backend/api.py` | `/healthz` also reports the commit on Vercel |

The API itself is unchanged.

## Checked on this computer

| Check | Result |
|---|---|
| Clean copy on Python 3.12 (Vercel's default), started from `index.py`, against the current API with invented data | PASS: 373 comparisons, 0 different |
| Permission check of the browser (CORS), allowed and foreign site | PASS: same answers |
| Backend tests on Python 3.11 and 3.12 | PASS: 498 each; 49 skipped, they need a database |
| On Vercel: build, health, CORS for the live and a foreign site, access without sign-in, forged token | PASS |
| On Vercel: five visits, each after 21 quiet minutes | PASS: all answered, 0.8 to 2.2 s, no 429 or 5xx |
| Owner's account on the live site: sign in, add, edit and delete one entry | PASS (reported by the owner, 2026-12-31) |

## Step 1: put it on `main`

Commit, push `dev`, merge to `main`. Render deploys the same code again; nothing changes for users.

## Step 2: create the Vercel project (owner)

1. Sign in at vercel.com with the GitHub account that owns the repository. Choose **Hobby**. No card.
2. **Add New > Project**, and import the Trakoria repository.
3. **Root Directory: `backend`.** This matters most. The framework should show FastAPI.
4. Add these variables, for **Production** only, with the values Render has now:

   | Name | Value |
   |---|---|
   | `SUPABASE_URL` | same as in Render |
   | `SUPABASE_ANON_KEY` | same as in Render |
   | `CORS_ORIGINS` | `https://trakoria.pages.dev` |

   **Do not add** the service role key or a database address. The API does not use them.
5. Deploy. If system variables are switched off, turn on "Enable access to System Environment Variables" so that `/healthz` shows the commit.
6. Open `https://<project>.vercel.app/healthz`. It should say `"status":"ok"`.

If Vercel refuses a commit: on Hobby, its author must be the owner of the Vercel account.

## Step 3: test beside Render

- `/healthz`, the CORS check from the live site's address, and a request without sign-in (must be refused).
- Five visits after at least 20 minutes without traffic. **Pass: all answer, each within 3 seconds, no 429 or 5xx.**
- No signed-in check here: `CORS_ORIGINS` allows only the live site, so that check comes right after the switch.

## Step 4: switch

1. **First:** Vercel > Team Settings > Data Preferences > Opt-Out. The policy promises it.
2. The five quiet-time visits of step 3 pass.
3. Release v3.1.3 to `main`. It allows the address (`frontend/public/_headers`), names Vercel in the policies, and announces it in What's new. The policy promises an announcement **before** a new provider receives entries, so release first and switch after.
4. Cloudflare Pages: set `VITE_API_BASE_URL` to `https://trakoria.vercel.app` for Production and redeploy.
5. At once: sign in on the live site, then add, edit and delete one test entry. If anything fails, go back to Render (below). Keep Render for two weeks.

**Back to Render:** set `VITE_API_BASE_URL` to the old address and redeploy. No data moves: both use the same database.

## Limits to watch

Free plan: 1,000,000 calls and 4 hours of processing a month. Vercel can pause the project above that, typically for 30 days.

Sources, read 2026-12-31: [FastAPI](https://vercel.com/docs/frameworks/backend/fastapi), [Python](https://vercel.com/docs/functions/runtimes/python), [regions](https://vercel.com/docs/functions/configuring-functions/region), [Git settings](https://vercel.com/docs/project-configuration/git-configuration), [Hobby](https://vercel.com/docs/plans/hobby), [terms](https://vercel.com/legal/terms).
