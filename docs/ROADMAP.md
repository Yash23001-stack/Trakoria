# Trakoria roadmap

Agreed with the owner on 2026-12-19. Guiding principle: make it dependable, then intelligent, then a proper mobile product.

| Task | Goal | State |
|---|---|---|
| T-013 | Production stabilization of 2026-12-RC1: deployment verification, production smoke tests, bug reconciliation, performance and cold-start review, final verdict | **In progress** (`docs/release/T-013-production-verification.md`) |
| T-013 follow-ups | BUG-009, BUG-019, BUG-023 to BUG-027 fixed on dev (2026-12-19); a possible Supabase move to Singapore remains | In progress |
| T-014 | Mobile experience and PWA: navigation, transaction entry, installability, offline screen (no financial data cached on device) | **In progress**: step 1, the installable app, released on 2026-12-25; install and offline message confirmed on Android, sign-in from the installed app to be confirmed. Step 2, a free API host trial: milestone 1 done locally, Supabase Edge Functions recommended (`docs/T-014-STEP-2-API-HOST-TRIAL.md`) |
| Private beta | 5 to 10 real testers, then decide from their feedback (`docs/beta/BETA_READINESS.md`). The API host migration (T-014 step 2) is paused by the owner since 2026-12-25 | **In progress**: milestones 1 and 2 built on dev, release RC6 prepared |
| T-015 | Financial intelligence: trends, categories, monthly comparison, budget insights, savings (database-side, RLS-respecting) | Planned |
| T-016 | Data management and reliability: verified backups with restore drills, exports, account deletion, lifecycle | Planned (Supabase Free has no downloadable automatic backups) |
| T-017 | Android application: Capacitor, deep-link auth, signing, private beta | Planned (Google Play registration has a one-time fee) |
| T-018 | AI financial assistant | **Parked by the owner ("Not now", 2026-12-19)** |

Every task follows the same loop:
1. Plan, then owner go.
2. Work on `dev`.
3. Tests that fail without the fix.
4. Full QA, then an RC document.
5. PR, then the owner merges.
6. Post-deploy evidence.
7. Tracker and development log.

Database, infrastructure, push and deploy steps require explicit owner approval.
