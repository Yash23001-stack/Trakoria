-- Catalog-only pgTAP checks for a DISPOSABLE LOCAL Supabase after db reset.
-- Run with: supabase test db --local
-- Never run automated tests against a hosted project. No financial rows read.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
select plan(8);

select is((select count(*)::integer from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('categories', 'transactions', 'budgets')
    and c.relkind = 'r' and c.relrowsecurity), 3, 'All financial tables have RLS');

select ok(has_schema_privilege('authenticated', 'public', 'USAGE'),
  'Authenticated has public schema USAGE');

select is((select count(*)::integer
  from (values ('public.categories'), ('public.transactions'), ('public.budgets')) t(name)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                    ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) p(operation)
  where has_table_privilege('anon', t.name, p.operation)), 0, 'Anon has no financial table rights');

select is((select count(*)::integer
  from (values ('public.categories'), ('public.transactions'), ('public.budgets')) t(name)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                    ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) p(operation)
  where has_table_privilege('authenticated', t.name, p.operation) is distinct from
    (p.operation = 'SELECT' or (t.name <> 'public.categories'
      and p.operation in ('INSERT', 'UPDATE', 'DELETE')))), 0, 'Authenticated has exact required table rights');

select is((select count(*)::integer from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
  cross join (values ('anon'), ('authenticated')) r(name)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(operation)
  where n.nspname = 'public' and c.relname in ('categories', 'transactions', 'budgets')
    and has_column_privilege(r.name, c.oid, a.attnum, p.operation) is distinct from
      (r.name = 'authenticated' and (p.operation = 'SELECT' or
        (c.relname <> 'categories' and p.operation in ('INSERT', 'UPDATE')) or
        (c.relname = 'categories' and p.operation = 'INSERT' and a.attname in ('user_id', 'name', 'type')) or
        (c.relname = 'categories' and p.operation = 'UPDATE' and a.attname in ('name', 'hidden'))))),
  0, 'No unexpected column rights');

select is((select count(*)::integer from pg_policies
  where schemaname = 'public' and tablename in ('categories', 'transactions', 'budgets')),
  11, 'Eleven policies after user categories');

select is((select count(*)::integer from pg_policies
  where schemaname = 'public' and tablename in ('categories', 'transactions', 'budgets')
    and roles = array['authenticated']::name[] and permissive = 'PERMISSIVE'
    and (tablename <> 'categories' or cmd in ('SELECT', 'INSERT', 'UPDATE'))
    and ((cmd = 'INSERT' and qual is null) or qual = '(user_id = auth.uid())')
    and ((cmd in ('INSERT', 'UPDATE') and with_check = '(user_id = auth.uid())')
      or (cmd in ('SELECT', 'DELETE') and with_check is null))),
  11, 'Policies constrain reads and writes to auth.uid()');

select is((select count(*)::integer
  from (values ('public.set_updated_at()'),
    ('public.ensure_owned_category_matches_transaction()'),
    ('public.ensure_owned_category_matches_budget()'),
    ('public.create_default_categories_for_user(uuid)'),
    ('public.handle_new_auth_user()'),
    ('public.guard_own_categories()')) f(signature)
  cross join (values ('anon'), ('authenticated'), ('authenticator'), ('service_role')) r(name)
  where not has_function_privilege(r.name, f.signature, 'EXECUTE')),
  24, 'All six internal functions deny direct API/service-role execution');

select * from finish();
rollback;
