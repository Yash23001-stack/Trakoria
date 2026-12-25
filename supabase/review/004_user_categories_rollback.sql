-- Undo the permissions and rules of migration 004. NOT a migration; run only if needed.
-- Release an application version that does not need them first (the app then shows a
-- read-only list). Keeps every category and the hidden column, so no user data is lost
-- and no transaction or budget loses its category.
begin;
set local lock_timeout = '5s';
revoke insert (user_id, name, type), update (name, hidden)
on table public.categories from authenticated;
drop policy categories_insert_own on public.categories;
drop policy categories_update_own on public.categories;
drop trigger categories_own_guard on public.categories;
drop function public.guard_own_categories();
alter table public.categories drop constraint categories_name_tidy;
commit;
