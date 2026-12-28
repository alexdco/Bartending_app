-- recipe_rating_summary ran as security invoker, but ratings_select only lets
-- a user read their own rows, so every visitor's summary counted only their
-- own rating: a recipe rated by someone else always showed "No ratings yet"
-- (found by /check verify for spec 0038 AC-7). The summary is meant to be a
-- public read, so it now runs as its owner. It still returns only the average
-- and the count, never a rating row or a user id, so no individual rating is
-- exposed.

create or replace function public.recipe_rating_summary(p_recipe_id uuid)
returns table (
  average real,
  count int
)
language sql
stable
security definer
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
