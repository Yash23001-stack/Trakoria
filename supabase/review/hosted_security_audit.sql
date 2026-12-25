-- Trakoria hosted security audit (BUG-002). READ-ONLY.
-- Expects migrations 001, 002 and 004. Before 004 is applied, C02 shows REVIEW and
-- C07 to C12 show FAIL because the category rules are not there yet.
-- One SELECT over catalog metadata: no financial rows, no secrets, no writes,
-- no extensions created. Safe to run in the Supabase SQL editor; the editor
-- shows a single result table (check, expected, actual, result).
-- Mirrors supabase/tests/data_api_grants.test.sql (local pgTAP) and adds
-- migration-history, trigger, function-setting and exposure checks.
with
fin(name) as (values ('public.categories'), ('public.transactions'), ('public.budgets')),
ops(op) as (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                   ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')),
internal_fn(sig) as (values ('public.set_updated_at()'),
  ('public.ensure_owned_category_matches_transaction()'),
  ('public.ensure_owned_category_matches_budget()'),
  ('public.create_default_categories_for_user(uuid)'),
  ('public.handle_new_auth_user()'),
  ('public.guard_own_categories()')),
checks(id, check_name, expected, actual) as (
  select 'C01', 'Postgres major version (002 requires 17+)', '>= 17',
         (current_setting('server_version_num')::int / 10000)::text
  union all
  select 'C02', 'Migration history recorded (supabase_migrations)', 'includes 001, 002 and 004',
         case when to_regclass('supabase_migrations.schema_migrations') is null
              then 'no migration history table'
              else coalesce((xpath('/row/v/text()', query_to_xml(
                'select string_agg(version || coalesce('':'' || name, ''''), '', '' order by version) as v
                   from supabase_migrations.schema_migrations', false, true, '')))[1]::text, 'empty') end
  union all
  select 'C03', 'Financial tables exist with RLS enabled', '3',
         (select count(*)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname in ('categories', 'transactions', 'budgets')
            and c.relkind = 'r' and c.relrowsecurity)
  union all
  select 'C04', 'authenticated has USAGE on schema public', 'true',
         has_schema_privilege('authenticated', 'public', 'USAGE')::text
  union all
  select 'C05', 'anon table privileges on financial tables', '0',
         (select count(*)::text from fin cross join ops
          where to_regclass(fin.name) is not null and has_table_privilege('anon', fin.name, ops.op))
  union all
  select 'C06', 'authenticated table privileges differing from required', '0',
         (select count(*)::text from fin cross join ops
          where to_regclass(fin.name) is not null
            and has_table_privilege('authenticated', fin.name, ops.op) is distinct from
              (ops.op = 'SELECT' or (fin.name <> 'public.categories' and ops.op in ('INSERT', 'UPDATE', 'DELETE'))))
  union all
  select 'C07', 'Unexpected column privileges (anon/authenticated)', '0',
         (select count(*)::text from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
          cross join (values ('anon'), ('authenticated')) r(name)
          cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(op)
          where n.nspname = 'public' and c.relname in ('categories', 'transactions', 'budgets')
            and has_column_privilege(r.name, c.oid, a.attnum, p.op) is distinct from
              (r.name = 'authenticated' and (p.op = 'SELECT' or (c.relname <> 'categories' and p.op in ('INSERT', 'UPDATE'))
                or (c.relname = 'categories' and p.op = 'INSERT' and a.attname in ('user_id', 'name', 'type'))
                or (c.relname = 'categories' and p.op = 'UPDATE' and a.attname in ('name', 'hidden')))))
  union all
  select 'C08', 'Policies on financial tables', '11',
         (select count(*)::text from pg_policies
          where schemaname = 'public' and tablename in ('categories', 'transactions', 'budgets'))
  union all
  select 'C09', 'Policies limited to authenticated and auth.uid()', '11',
         (select count(*)::text from pg_policies
          where schemaname = 'public' and tablename in ('categories', 'transactions', 'budgets')
            and roles = array['authenticated']::name[] and permissive = 'PERMISSIVE'
            and (tablename <> 'categories' or cmd in ('SELECT', 'INSERT', 'UPDATE'))
            and ((cmd = 'INSERT' and qual is null) or qual = '(user_id = auth.uid())')
            and ((cmd in ('INSERT', 'UPDATE') and with_check = '(user_id = auth.uid())')
              or (cmd in ('SELECT', 'DELETE') and with_check is null)))
  union all
  select 'C10', 'Policy list (table:command)', 'categories: S,I,U; budgets and transactions: S,I,U,D',
         (select coalesce(string_agg(tablename || ':' || cmd, ', ' order by tablename, cmd), 'none') from pg_policies
          where schemaname = 'public' and tablename in ('categories', 'transactions', 'budgets'))
  union all
  select 'C11', 'Internal functions: denied EXECUTE for anon/authenticated/authenticator/service_role', '24',
         (select count(*)::text from internal_fn
          cross join (values ('anon'), ('authenticated'), ('authenticator'), ('service_role')) r(name)
          where to_regprocedure(internal_fn.sig) is not null
            and not has_function_privilege(r.name, internal_fn.sig, 'EXECUTE'))
  union all
  select 'C12', 'Internal function security settings correct', '6',
         (select count(*)::text from pg_proc p
          where p.oid in (select to_regprocedure(sig) from internal_fn)
            and p.prosecdef = (p.proname in ('create_default_categories_for_user', 'handle_new_auth_user'))
            and exists (select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%'))
  union all
  select 'C13', 'Ownership, category and signup triggers present', '4',
         (select count(*)::text from pg_trigger t
          where not t.tgisinternal and t.tgname in ('transactions_category_guard', 'budgets_category_guard', 'categories_own_guard',
                                                    'on_auth_user_created_create_default_categories'))
  union all
  select 'C14', 'Other public tables/views reachable by anon or authenticated', 'none',
         (select coalesce(string_agg(distinct c.relname, ', '), 'none') from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
          cross join (values ('anon'), ('authenticated')) r(name)
          cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) p(op)
          where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p', 'f')
            and c.relname not in ('categories', 'transactions', 'budgets')
            and has_table_privilege(r.name, c.oid, p.op))
  union all
  select 'C15', 'Other public functions executable by anon', 'none',
         (select coalesce(string_agg(p.oid::regprocedure::text, ', '), 'none') from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.prokind in ('f', 'p')
            and p.oid not in (select to_regprocedure(sig) from internal_fn)
            and has_function_privilege('anon', p.oid, 'EXECUTE'))
  union all
  select 'C16', 'Financial tables owned by postgres', '3',
         (select count(*)::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname in ('categories', 'transactions', 'budgets')
            and pg_get_userbyid(c.relowner) = 'postgres')
)
select id, check_name, expected, actual,
       case
         when id = 'C01' then case when actual::int >= 17 then 'PASS' else 'FAIL' end
         when id = 'C02' then case when actual ~ '(^|, )001' and actual ~ '(^|, )002' and actual ~ '(^|, )004' then 'PASS'
                                   else 'REVIEW' end
         when id = 'C10' then 'INFO'
         when actual = expected then 'PASS'
         else 'FAIL'
       end as result
from checks
order by id;
