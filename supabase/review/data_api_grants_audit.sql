-- Read-only catalog audit. No financial rows, secrets, or mutations.
-- Run manually on the intended project; this file is not a migration.
-- NULL privileges indicate a missing object/role, never a successful check.
with expected(table_name, operation, authenticated_required) as (
  select t.table_name, p.operation,
         p.operation = 'SELECT' or
           (t.table_name <> 'categories' and p.operation in ('INSERT', 'UPDATE', 'DELETE'))
  from (values ('categories'), ('transactions'), ('budgets')) t(table_name)
  cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'),
                    ('TRUNCATE'), ('REFERENCES'), ('TRIGGER'), ('MAINTAIN')) p(operation)
)
select e.table_name, e.operation, r.rolname,
       c.oid is not null as object_exists,
       c.relrowsecurity as rls_enabled,
       has_schema_privilege(r.oid, 'public', 'USAGE') as schema_usage,
       has_table_privilege(r.oid, c.oid, e.operation) as effective_allowed,
       case when r.rolname = 'service_role' then null
         else r.rolname = 'authenticated' and e.authenticated_required end as expected_allowed,
       c.relacl as direct_acl
from expected e
cross join (values ('anon'), ('authenticated'), ('service_role')) wanted(role_name)
left join pg_roles r on r.rolname = wanted.role_name
left join pg_namespace n on n.nspname = 'public'
left join pg_class c on c.relnamespace = n.oid and c.relname = e.table_name
order by e.table_name, r.rolname, e.operation;

-- Column-only privileges can survive separately from table privileges.
select c.relname, a.attname, r.rolname, p.operation,
       has_column_privilege(r.oid, c.oid, a.attnum, p.operation) as effective_allowed
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
cross join pg_roles r
cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('REFERENCES')) p(operation)
where n.nspname = 'public' and c.relname in ('categories', 'transactions', 'budgets')
  and r.rolname in ('anon', 'authenticated')
order by c.relname, a.attnum, r.rolname, p.operation;

select tablename, policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public' and tablename in ('categories', 'transactions', 'budgets')
order by tablename, policyname;

-- Five internal functions: no direct API or service-role EXECUTE expected.
select wanted.signature, r.rolname, p.oid is not null as object_exists,
       has_function_privilege(r.oid, p.oid, 'EXECUTE') as effective_execute,
       p.prosecdef as security_definer, p.proconfig
from (values ('public.set_updated_at()'),
             ('public.ensure_owned_category_matches_transaction()'),
             ('public.ensure_owned_category_matches_budget()'),
             ('public.create_default_categories_for_user(uuid)'),
             ('public.handle_new_auth_user()')) wanted(signature)
cross join pg_roles r
left join pg_proc p on p.oid = to_regprocedure(wanted.signature)
where r.rolname in ('anon', 'authenticated', 'authenticator', 'service_role')
order by wanted.signature, r.rolname;

-- Inventory drift: review extra views, materialized views, sequences or tables.
select c.relname, c.relkind, c.relrowsecurity, c.relacl
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S', 'f')
order by c.relkind, c.relname;
