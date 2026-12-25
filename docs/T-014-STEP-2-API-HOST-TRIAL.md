# T-014 step 2: free API host trial (BUG-030)

Written 2026-12-25 on `dev` over `ccb6387`. Local work with generated data only. Nothing was deployed, and the live API, database and DNS were not touched.

> **Paused by the owner on 2026-12-25** until beta feedback and real performance needs justify it. Kept as it is; nothing here is in use.

## 1. Result

| Option | Verdict |
|---|---|
| Current Python API on Cloudflare Workers Free | **No.** It runs, but needs more processing time than the free plan allows |
| **Read and write API rewritten in TypeScript on Supabase Edge Functions Free** | **Recommended for the trial.** Far inside the limits, and no new provider |
| The same TypeScript code on Cloudflare Workers Free | Fallback. Fits, with less room |

The cost of leaving Render for free is a rewrite of the API, about 1,700 lines of Python, in TypeScript. The first part, sign-in and the dashboard, is written and gives the same answers as the current API.

**Not proven yet:** how fast a real Supabase function wakes after being idle. That needs a deployment (milestone 2) and decides whether we continue.

## 2. Can Cloudflare run the current backend?

The real backend ran in Cloudflare's own local runtime (`pywrangler dev`), unchanged, behind a 50-line adapter.

| Need | Finding |
|---|---|
| FastAPI, Pydantic, PyJWT, cryptography | Work. 18.7 MB of packages; the limit is 64 MB |
| Settings from environment variables | Need an adapter |
| `requests` calls to Supabase, signing-key download | No normal network sockets; replaced by the platform's `fetch` |
| Threads for parallel reads (`financial.py`) | Do not work; reads ran one after the other |
| Answers | Equal to the current API in 41 of 41 comparisons |
| **Processing time** | **Over the 10 ms limit for a normal dashboard** |

## 3. Processing time per request

CPU time of the server process divided by requests, on the owner's PC. A real host will differ; the comparison between columns is what matters. The Cloudflare columns subtract 5.3 ms, the local tool's own cost measured with an almost empty route.

| Request | Python on Cloudflare | TypeScript on Cloudflare | TypeScript on Deno (Supabase's runtime) | Python today |
|---|---|---|---|---|
| Sign-in check | 6 ms | 1 ms | 0.5 ms | 1 ms |
| Dashboard, 30 entries | 11 ms | 3 ms | 1.1 ms | 5 ms |
| Dashboard, 100 entries | 14 ms | 2 ms | 1.4 ms | 6 ms |
| Dashboard, 300 entries | 20 ms | 3 ms | 1.6 ms | 10 ms |
| Dashboard, 1,000 entries | 45 ms | 4 ms | 3.5 ms | 22 ms |
| **Free limit** | **10 ms** | **10 ms** | **2,000 ms** | none |

Cloudflare tolerates rare overruns only. Repeated ones return error 1102, so Python users would see random failures that grow with their history.

## 4. Free plans compared

Official pages, read 2026-12-25. "Not stated" means the page did not say.

| | Render (today) | Supabase Edge Functions | Cloudflare Workers |
|---|---|---|---|
| Idle behaviour | Sleeps after 15 min; about 1 min to wake | Starts on demand; "milliseconds" claimed, no figure | Starts on demand; Python about 1 s by Cloudflare's own test |
| Requests | 750 hours a month | 500,000 a month | 100,000 a day |
| Processing per request | No limit; 0.1 CPU | 2 s | 10 ms |
| Memory | 512 MB | 256 MB | 128 MB |
| Outgoing calls per request | Not stated | Not stated | 50 |
| Data transfer | Limited, not checked | 5 GB a month, shared with the database | Not stated |
| At the limit | Suspended | No charge listed for Free; exact behaviour not stated | Error 1027 until midnight UTC |
| Terms | "Do not use for production" | No such statement found | No such statement found |
| New provider for user data | No | **No** | Yes (today it serves only the site) |
| Language | Python | TypeScript | Both |
| Payment card | Not stated | Not stated | Not stated |

**Ruled out:** Koyeb (sleeps after 1 hour; "should not be used for production"), Northflank (payment card required), Google Cloud Run and Fly.io (billing account or card, can charge), PythonAnywhere (outgoing calls only to listed sites), Deno Deploy (closing in April 2027), Vercel (non-commercial, decided earlier).

Sources: [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Python Workers](https://developers.cloudflare.com/workers/languages/python/), [Workers cold starts](https://developers.cloudflare.com/changelog/post/2025-12-08-python-cold-start-improvements/), [Supabase function limits](https://supabase.com/docs/guides/functions/limits), [function pricing](https://supabase.com/docs/guides/functions/pricing), [Supabase pricing](https://supabase.com/pricing), [function regions](https://supabase.com/docs/guides/functions/regional-invocation), [Render Free](https://render.com/docs/free), [Koyeb](https://www.koyeb.com/docs/reference/instances), [Northflank](https://northflank.com/pricing), [Fly.io](https://docs.fly.io/about/pricing), [Google free tier](https://docs.cloud.google.com/free/docs/free-cloud-features), [PythonAnywhere](https://www.pythonanywhere.com/pricing/), [Deno Deploy](https://deno.com/deploy/pricing).

## 5. Why Supabase first

- Trakoria already cannot work without Supabase, so this removes one point of failure instead of adding one.
- The live site's security header already allows the Supabase address.
- The function can be pinned to the database's region.
- Row level security stays the second barrier: the function passes on the user's own token and never uses the service key.
- The code uses web standards only, so it can move to Cloudflare without a rewrite.

**Risks**

| Risk | Handling |
|---|---|
| Real wake-up time unknown | Milestone 2 measures it before more is built |
| A rewrite could change money results | Every route must match the current API in `check.py` before it is used |
| Two versions of the rules during the move | Freeze API features until the switch; Python stays the reference |
| 5 GB transfer is shared | A dashboard with 100 entries is 16 KB; watch usage in the Supabase dashboard |
| Free projects pause after a week without use | Same as today |
| Free limits can change | Portable code; Render stays ready |

## 6. Milestones

| | What | Needs from the owner | State |
|---|---|---|---|
| **1** | Sign-in and dashboard in `trials/edge-api/`, compared locally | Nothing | **DONE** |
| **2** | Deploy that read-only version to a **separate free Supabase project** with generated data and measure wake-up | Approval; create the project | Next |
| 3 | All remaining routes: entries, budgets, categories, exports. Each compared with the current API, writes on throwaway PostgreSQL | Go after milestone 2 | |
| 4 | Deploy beside Render in the live project; test signed in with the test account | Approval | |
| 5 | Point the site to it with `VITE_API_BASE_URL`. Render stays running; going back means restoring that value and rebuilding | Approval | |

**Milestone 2 passes when**

| Check | Target |
|---|---|
| 10 first requests, each after 20 idle minutes | All answered; none with 429, 502, 503 or 504; slowest under 3 s |
| 200 dashboard requests while awake | No failures; middle value no slower than the 0.83 s measured on production on 2026-12-20 |
| Two test users | Neither sees the other's entries |
| Forged, expired and missing sign-ins | Refused |

If wake-up fails the target, the same code is tried on Cloudflare Workers before anything else is written.

## 7. Test evidence

`trials/edge-api/check.py` starts a synthetic Supabase, the current FastAPI backend and the trial on this computer and compares status, body and security headers.

| Check | Result |
|---|---|
| 62 generated users, 5 months each, 0 to 2,600 entries, all budget types | PASS, equal |
| 22 good and forged tokens, malformed headers, bad dates, foreign site, storage failures, signing keys unavailable | PASS, equal, except BUG-042 |
| Total | 373 comparisons, 0 unexpected differences, 2 known (BUG-042) |
| Five deliberate mistakes (week start, audience, signature, last budget day, second page) | Each one detected |
| TypeScript strict check | PASS |
| Real Supabase or Cloudflare deployment, wake-up time, real network, real database | **NOT RUN** |

## 8. Bugs found in the current API

- **BUG-041:** the API accepts a custom budget without an end date (the form does not). From then on that account's dashboard and budget list fail with a 500, because the code plans its reads month by month up to the year 10000. The trial reads such a range in pages and answers normally.
- **BUG-042:** a forged token that names a signing key of another type gets a 500 instead of 401. Access is still refused.
