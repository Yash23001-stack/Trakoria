-- Trakoria: users manage their own categories. Requires 001 and 002. One-time migration.
-- PostgreSQL 17+, effective migration role postgres. Run it as one transaction.
-- 003 stays reserved for the unused backfill draft in supabase/review.
--
-- What changes for signed-in users, on their own rows only:
--   INSERT (user_id, name, type) and UPDATE (name, hidden). No DELETE: hiding keeps
--   old transactions and budgets correct. is_default cannot be set through the API.
-- Rules held here, so no client can skip them: at most 50 own categories, names of
-- 1 to 30 characters, no renaming of defaults, no duplicates (index from 001).
-- No existing row is changed. The previous application keeps working.

set local lock_timeout = '5s';

do $$
begin
  if current_setting('server_version_num')::integer < 170000 then
    raise exception 'Trakoria 004 requires PostgreSQL 17 or newer.';
  end if;
  if current_user <> 'postgres' then
    raise exception 'Expected effective migration role postgres.';
  end if;
  if (select count(*) from pg_policies where schemaname = 'public'
      and tablename in ('categories', 'transactions', 'budgets')) <> 9
     or (select count(*) from pg_policies
         where schemaname = 'public' and tablename = 'categories') <> 1 then
    raise exception 'Unexpected financial policies: is 002 applied, or 004 already applied?';
  end if;
end;
$$;

alter table public.categories add column hidden boolean not null default false;

alter table public.categories add constraint categories_name_tidy check (
  name = btrim(name) and char_length(name) between 1 and 30 and name !~ '[[:cntrl:]]'
);

create function public.guard_own_categories()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if old.is_default and new.name is distinct from old.name then
      raise exception 'Default categories cannot be renamed.' using errcode = 'TK002';
    end if;
    return new;
  end if;
  if not new.is_default then
    -- One at a time per user, so simultaneous requests cannot pass the limit together.
    perform pg_advisory_xact_lock(hashtextextended('trakoria.categories:' || new.user_id::text, 0));
    if (select count(*) from public.categories c
        where c.user_id = new.user_id and not c.is_default) >= 50 then
      raise exception 'Category limit reached.' using errcode = 'TK001';
    end if;
  end if;
  return new;
end;
$$;

-- Installed triggers need no EXECUTE right; nobody should call this directly.
revoke all privileges on function public.guard_own_categories()
from public, anon, authenticated, authenticator, service_role;

create trigger categories_own_guard
before insert or update on public.categories
for each row
execute function public.guard_own_categories();

grant insert (user_id, name, type), update (name, hidden)
on table public.categories to authenticated;

create policy categories_insert_own
  on public.categories for insert to authenticated
  with check (user_id = auth.uid());

create policy categories_update_own
  on public.categories for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Effective checks: any surprise aborts the whole migration.
do $$
begin
  if exists (select 1 from pg_attribute a
             cross join (values ('anon'), ('authenticated')) r(name)
             cross join (values ('INSERT'), ('UPDATE'), ('REFERENCES')) p(operation)
             where a.attrelid = 'public.categories'::regclass and a.attnum > 0 and not a.attisdropped
               and has_column_privilege(r.name, a.attrelid, a.attnum, p.operation) is distinct from (
                 r.name = 'authenticated' and (
                   (p.operation = 'INSERT' and a.attname in ('user_id', 'name', 'type'))
                   or (p.operation = 'UPDATE' and a.attname in ('name', 'hidden'))))) then
    raise exception 'Unexpected category column privileges.';
  end if;
  if has_table_privilege('authenticated', 'public.categories', 'DELETE')
     or has_table_privilege('anon', 'public.categories', 'SELECT') then
    raise exception 'Unexpected category table privileges.';
  end if;
  if (select count(*) from pg_policies
      where schemaname = 'public' and tablename = 'categories'
        and roles = array['authenticated']::name[]) <> 3 then
    raise exception 'Unexpected category policies.';
  end if;
  if exists (select 1 from (values ('anon'), ('authenticated'), ('authenticator'), ('service_role')) r(name)
             where has_function_privilege(r.name, 'public.guard_own_categories()', 'EXECUTE')) then
    raise exception 'Unexpected execution right on the category guard.';
  end if;
end;
$$;
