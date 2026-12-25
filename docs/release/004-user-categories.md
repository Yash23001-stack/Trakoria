# Migration 004: users' own categories

Status: **applied to the hosted project by the owner on 2026-12-25** and recorded in the migration history. The hosted audit returned PASS on every check, with C10 as INFO.

| File | Use |
|---|---|
| `supabase/migrations/004_user_categories.sql` | The migration |
| `supabase/review/004_user_categories_rollback.sql` | Undo, keeping all categories |
| `supabase/review/hosted_security_audit.sql` | Read-only check afterwards |

## What it changes

- Adds a `hidden` column (default `false`) and a rule for tidy names of 1 to 30 characters.
- Lets a signed-in user add a category (owner, name, type) and change its name or `hidden`, on their own rows only. No delete, and no way to mark a category as a default.
- Adds a guard: at most 50 own categories, and defaults cannot be renamed.
- Changes no existing row.

## Order

It works with the current live application, and the new application works without it (the category list is then read-only). Apply it first, check it, then release.

## Steps for the owner

1. Run the migration in the Supabase SQL editor as one transaction, between `begin;` and `commit;`. Any surprise in the database aborts it and changes nothing.
2. Record it: `insert into supabase_migrations.schema_migrations (version, name) values ('004', 'user_categories');`
3. Run `hosted_security_audit.sql`. Expect PASS on every line except C10, which is INFO.

## If something is wrong

Run the rollback file. Do not drop the `hidden` column or delete categories: transactions and budgets refer to them.
