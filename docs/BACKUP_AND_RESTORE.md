# Backup and restore

Supabase Free has no automatic backups. `scripts/backup_database.py` makes one and proves that it can be restored. It only reads from the hosted project.

**During the beta: run it before inviting anyone, then at least twice a week, and before every database change.** Everything entered since the last backup would be lost with the database.

## Make a backup

1. In Supabase open **Connect** and choose **Session pooler**. Note the host and the user.
2. Run this in PowerShell with your own host and user. It asks for the database password and does not show or store it.

```powershell
& "C:\Yash Personal\Trakoria\backend\.venv\Scripts\python.exe" "C:\Yash Personal\Trakoria-worktrees\integration\scripts\backup_database.py" --host "YOUR-POOLER-HOST" --user "postgres.YOUR-PROJECT-REF" --folder "C:\Yash Personal\Trakoria-backups\database"
```

3. Expect `Backup written and test-restored` and a row count for each table. Compare the counts with what you expect.

| Message | Meaning |
|---|---|
| `Backup written and test-restored` | The copy was loaded into a temporary PostgreSQL server on this computer and every row was counted |
| `BACKUP FAILED` | No finished backup exists. A file ending in `.unverified` is not a backup |

**The file contains every user's finances, email address and password hash.** Keep it out of the repository and shared or synchronised folders. Copy it to one encrypted place outside this computer. Delete backups you no longer need: they still hold the data of users who asked to be deleted.

## Restore

Never restore straight into the live project.

- **Some entries were lost:** load the backup into a temporary PostgreSQL server, find the missing rows, and review the exact statements before adding them to the live database.
- **The whole project was lost:** create a new free project, apply migrations 001, 002 and 004 in order, load `auth.users` and `auth.identities`, then categories, transactions and budgets with triggers disabled. The site and API need the new project's address and key. **This path has not been practised on a hosted project.**

## Tested

`backend/tests/test_backup_postgres.py`, on a throwaway PostgreSQL 18 server with generated data: complete copy and restore, special characters, damaged file, missing table, failed connection, folder inside a repository. The owner made the first backup of the hosted project on 2026-12-25; it was test-restored in full.

## Delete a tester's account

In Supabase open **Authentication > Users** and delete the user. The database then removes all their categories, transactions and budgets. This cannot be undone; offer an export first.
