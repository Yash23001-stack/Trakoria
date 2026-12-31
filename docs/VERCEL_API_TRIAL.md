# API trial on Vercel (BUG-030)

Written 2026-12-31 on `dev` over `110f8cc`. **Not deployed.** The live site keeps using Render until the owner decides to switch.

Why: Render's free server sleeps after 15 minutes, and its edge sometimes answers `429` instead of waking it. Nobody can sign in then.

Vercel was ruled out earlier because its free plan is for personal, non-commercial use. The owner asked for this trial on 2026-12-31. Trakoria is free and has no ads, but **ask Vercel to confirm that it fits before the switch**. Charging money would need a paid plan.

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
| Vercel's own build, wake-up time, real accounts | NOT RUN: needs the deployment |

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
- One signed-in check with the owner's test account from a local site.

## Step 4: switch (separate approval)

1. Allow the Vercel address in `frontend/public/_headers` (`connect-src`) and in its test. Without this the browser blocks it.
2. Name Vercel in `frontend/src/legal/providers.ts` and the privacy text **before** real entries go through it.
3. Release, then change `VITE_API_BASE_URL` in Cloudflare Pages and redeploy.
4. Keep Render for two weeks.

**Back to Render:** set `VITE_API_BASE_URL` to the old address and redeploy. No data moves: both use the same database.

## Limits to watch

Free plan: 1,000,000 calls and 4 hours of processing a month. Vercel can pause the project above that, typically for 30 days.

Sources, read 2026-12-31: [FastAPI](https://vercel.com/docs/frameworks/backend/fastapi), [Python](https://vercel.com/docs/functions/runtimes/python), [regions](https://vercel.com/docs/functions/configuring-functions/region), [Git settings](https://vercel.com/docs/project-configuration/git-configuration), [Hobby](https://vercel.com/docs/plans/hobby), [terms](https://vercel.com/legal/terms).
