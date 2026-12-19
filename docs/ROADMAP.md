# Trakoria roadmap

Agreed with the owner on 2026-12-19. Guiding principle: make it dependable, then intelligent, then a proper mobile product.

| Task | Goal | State |
|---|---|---|
| T-013 | Production stabilization of 2026-12-RC1: deployment verification, production smoke tests, bug reconciliation, performance and cold-start review, final verdict | **In progress** (`docs/release/T-013-production-verification.md`) |
| T-013 follow-ups | BUG-009 month-scoped loading with server-side export; BUG-019 legacy removal; BUG-023/024/025 headers, caching, API docs; possibly Supabase in Singapore (free tier, approved database steps) | Planned after the T-013 review |
| T-014 | Mobile experience and PWA: navigation, transaction entry, installability, offline app shell (no financial data cached on device) | Planned |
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
