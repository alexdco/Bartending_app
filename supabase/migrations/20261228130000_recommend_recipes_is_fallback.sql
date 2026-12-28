-- recommend_recipes answers a guest with no signals (no pantry, favorites,
-- recently viewed, ratings, or taste profile) with an A to Z fallback page,
-- so the home recommendations list was never empty and the spec 0038 AC-4
-- "Classics to start with" row never showed (found by /check verify). Each
-- row now says whether it came from that fallback, so home can treat an all
-- fallback page as "no recommendations" while the recipe page keeps using it.
--
-- Adding an output column changes the return type, which `create or replace`
-- cannot do, so the function is dropped and recreated. The body is the live
-- definition (checked on BartendingAppWeb 2026-12-28) with one change: each
-- page adds `is_fallback`. Nothing else in the database calls it.
-- Spec: docs/specs/0038-empty-states-ux-accessibility/index.md

begin;

drop function public.recommend_recipes(uuid[], uuid, integer, integer, text, boolean);

create function public.recommend_recipes(
  recent_recipe_ids uuid[] default '{}'::uuid[],
  current_recipe_id uuid default null::uuid,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  score real,
  base_name text,
  is_fallback boolean
)
language plpgsql
stable
set search_path to ''
as $function$
declare
  capped_recent_ids uuid[];
  resolved_locale text;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  select coalesce(array_agg(distinct rid), '{}'::uuid[])
  into capped_recent_ids
  from (
    select r.id as rid
    from unnest(coalesce(recent_recipe_ids, '{}'::uuid[])) with ordinality as t(id, ord)
    join public.recipes r on r.id = t.id and r.deleted_at is null
    order by t.ord
    limit 20
  ) capped;

  return query
  with weighted_ingredients as (
    select pi.ingredient_id, 1.0::real as weight
    from public.pantry_items pi
    where pi.user_id = auth.uid()
    union all
    select ri.ingredient_id, 0.75::real as weight
    from public.favorites f
    join public.recipe_ingredients ri on ri.recipe_id = f.recipe_id
    where f.user_id = auth.uid()
    union all
    select ri.ingredient_id, 0.5::real as weight
    from public.recipe_ingredients ri
    where ri.recipe_id = any (capped_recent_ids)
    union all
    select ri.ingredient_id,
      case ra.score
        when 5 then 1.0::real
        when 4 then 0.6::real
      end as weight
    from public.ratings ra
    join public.recipe_ingredients ri on ri.recipe_id = ra.recipe_id
    where ra.user_id = auth.uid()
      and ra.score >= 4
  ),
  ingredient_weights as (
    select ingredient_id, max(weight) as weight
    from weighted_ingredients
    group by ingredient_id
  ),
  recipe_totals as (
    select ri.recipe_id, count(*) as total_count
    from public.recipe_ingredients ri
    group by ri.recipe_id
  ),
  -- The old scored step, without its having clause: one row per candidate.
  overlap as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.image_url,
      r.alcoholic_status,
      (sum(coalesce(iw.weight, 0)) / rt2.total_count::real) as overlap_score,
      sum(coalesce(iw.weight, 0)) as overlap_weight,
      r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join public.recipe_ingredients ri on ri.recipe_id = r.id
    left join ingredient_weights iw on iw.ingredient_id = ri.ingredient_id
    where r.deleted_at is null
      and (current_recipe_id is null or r.id <> current_recipe_id)
      and not exists (
        select 1 from public.favorites f
        where f.user_id = auth.uid() and f.recipe_id = r.id
      )
      and not exists (
        select 1 from public.ratings ra
        where ra.user_id = auth.uid() and ra.recipe_id = r.id
      )
      -- Spec 0063 AC-5: filtered before limit and offset.
      and (not recommend_recipes.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
    group by r.id, rt.name, r.name, r.image_url, r.alcoholic_status, rt2.total_count
  ),
  -- Spec 0081 AC-12: the taste score, joined once per recipe after the
  -- ingredient grouping. No profile: no rows, so taste is 0.
  scored as (
    select
      o.id,
      o.name,
      o.image_url,
      o.alcoholic_status,
      (o.overlap_score + 0.5::real * coalesce(ts.score, 0)::real)::real as score,
      o.base_name
    from overlap o
    left join public.taste_scores(recommend_recipes.mocktails_only) ts
      on ts.recipe_id = o.id
    where o.overlap_weight > 0
       or coalesce(ts.score, 0) > 0
  ),
  scored_page as (
    select s.id, s.name, s.image_url, s.alcoholic_status, s.score, s.base_name,
           false as is_fallback
    from scored s
    order by s.score desc, s.name asc, s.id asc
    limit least(greatest(page_limit, 1), 50)
    offset greatest(page_offset, 0)
  ),
  fallback_page as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status, 0::real as score,
           r.name as base_name,
           true as is_fallback
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    where r.deleted_at is null
      and (current_recipe_id is null or r.id <> current_recipe_id)
      and not exists (
        select 1 from public.favorites f
        where f.user_id = auth.uid() and f.recipe_id = r.id
      )
      and not exists (
        select 1 from public.ratings ra
        where ra.user_id = auth.uid() and ra.recipe_id = r.id
      )
      and (not recommend_recipes.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
    order by r.name asc, r.id asc
    limit least(greatest(page_limit, 1), 50)
    offset greatest(page_offset, 0)
  )
  select * from scored_page
  where greatest(page_offset, 0) > 0
     or exists (select 1 from scored s)
  union all
  select * from fallback_page
  where greatest(page_offset, 0) = 0
    and not exists (select 1 from scored s);
end;
$function$;

revoke all on function public.recommend_recipes(uuid[], uuid, integer, integer, text, boolean) from public;
grant execute on function public.recommend_recipes(uuid[], uuid, integer, integer, text, boolean)
  to anon, authenticated, service_role;

commit;
