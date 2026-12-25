# Trial API (BUG-030)

A read-only copy of the sign-in check and dashboard route in TypeScript. **Not deployed and not used by the app.** Background and results: `docs/T-014-STEP-2-API-HOST-TRIAL.md`.

| File | Use |
|---|---|
| `handler.ts` | Routes, CORS, errors |
| `auth.ts` | Token verification |
| `dashboard.ts` | Money, budget periods and storage reads |
| `deno.ts` | Local start for Deno, the runtime of Supabase Edge Functions |
| `worker.ts` | Start for Cloudflare Workers, the fallback |
| `check.py` | Compares every answer with the current backend, using generated data on this computer |

Run the comparison in PowerShell (about 30 seconds). The first command downloads Deno once, outside the repository.

```powershell
npm install --prefix "$env:TEMP\trakoria-deno" deno
```

```powershell
& "C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe" "C:\Yash Personal\Trakoria-worktrees\integration\trials\edge-api\check.py" --deno "$env:TEMP\trakoria-deno\node_modules\@deno\win32-x64\deno.exe"
```

Expected last line: `373 comparisons, 0 different, 2 known (BUG-042)`.
