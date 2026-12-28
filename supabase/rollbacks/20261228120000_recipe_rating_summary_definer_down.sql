-- Rollback for 20261228120000_recipe_rating_summary_definer.sql.
-- Restores recipe_rating_summary exactly as
-- 20260917120100_recipe_rating_summary_function.sql defined it (security
-- invoker). Visitors then see only their own rating in the summary again.

begin;

create or replace function public.recipe_rating_summary(p_recipe_id uuid)
returns table (
  average real,
  count int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    avg(ra.score)::real as average,
    count(*)::int as count
  from public.ratings ra
  join public.recipes r on r.id = ra.recipe_id and r.deleted_at is null
  where ra.recipe_id = p_recipe_id;
$$;

revoke all on function public.recipe_rating_summary(uuid) from public;
grant execute on function public.recipe_rating_summary(uuid) to anon, authenticated;

commit;
