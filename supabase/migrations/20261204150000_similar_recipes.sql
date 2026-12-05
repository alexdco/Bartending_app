-- Spec 0081 (taste based discovery), build task 5: similar_recipes, the
-- "Similar drinks" row on recipe pages (AC-17, AC-18).
-- Spec: docs/specs/0081-taste-based-discovery/index.md
--
-- similarity = 0.5 * taste Jaccard + 0.4 * ingredient Jaccard
--            + 0.1 * same alcoholic status + 0.1 * the caller's taste score
--
-- Taste Jaccard runs over the two recipes' mapped axes (recipe_taste_axes),
-- ingredient Jaccard over their non staple ingredient ids. A Jaccard over
-- two empty sets is 0, never NaN. A candidate needs taste or ingredient
-- overlap above 0, so a viewed recipe with neither returns no rows. In
-- mocktails only mode only mocktail_safe_recipes appear, and boozy is left
-- out of the taste overlap and the taste score. With no session or no
-- profile, taste_scores returns no rows and the nudge is 0.
--
-- Security invoker, search_path ''. An unknown or soft deleted p_recipe_id
-- returns no rows, never an error.
--
-- Applied by hand in the dashboard SQL editor, after
-- 20261204140000_taste_recommendations_pantry.sql. Rollback:
-- supabase/rollbacks/20261204150000_similar_recipes_down.sql.
-- Checks: supabase/tests/similar_recipes_check.sql.

begin;

create function public.similar_recipes(
  p_recipe_id uuid,
  page_limit integer default 6,
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  base_name text,
  image_url text,
  alcoholic_status text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with viewed as (
    select r.id, r.alcoholic_status
    from public.recipes r
    where r.id = similar_recipes.p_recipe_id
      and r.deleted_at is null
  ),
  -- Mapped axes, boozy dropped in mocktails only mode (AC-9).
  axes as (
    select a.recipe_id, a.axis
    from public.recipe_taste_axes a
    where not (similar_recipes.mocktails_only and a.axis = 'boozy')
  ),
  ingredients as (
    select distinct ri.recipe_id, ri.ingredient_id
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    where not i.is_staple
  ),
  viewed_axes as (
    select a.axis from axes a join viewed v on v.id = a.recipe_id
  ),
  viewed_ingredients as (
    select x.ingredient_id from ingredients x join viewed v on v.id = x.recipe_id
  ),
  axis_count as (
    select a.recipe_id, count(*) as total, count(va.axis) as shared
    from axes a
    left join viewed_axes va on va.axis = a.axis
    group by a.recipe_id
  ),
  ingredient_count as (
    select x.recipe_id, count(*) as total, count(vi.ingredient_id) as shared
    from ingredients x
    left join viewed_ingredients vi on vi.ingredient_id = x.ingredient_id
    group by x.recipe_id
  ),
  -- Only recipes sharing at least one axis or ingredient can qualify.
  candidates as (
    select ac.recipe_id from axis_count ac where ac.shared > 0
    union
    select ic.recipe_id from ingredient_count ic where ic.shared > 0
  ),
  scored as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.name as base_name,
      r.image_url,
      r.alcoholic_status,
      r.fame_score,
      (
        0.5 * coalesce(
          coalesce(ac.shared, 0)::float8
            / nullif(coalesce(ac.total, 0) + (select count(*) from viewed_axes) - coalesce(ac.shared, 0), 0),
          0)
        + 0.4 * coalesce(
          coalesce(ic.shared, 0)::float8
            / nullif(coalesce(ic.total, 0) + (select count(*) from viewed_ingredients) - coalesce(ic.shared, 0), 0),
          0)
        + 0.1 * (case when r.alcoholic_status = v.alcoholic_status then 1 else 0 end)
        + 0.1 * coalesce(ts.score, 0)
      )::real as similarity
    from candidates c
    cross join viewed v
    join public.recipes r on r.id = c.recipe_id
    left join axis_count ac on ac.recipe_id = r.id
    left join ingredient_count ic on ic.recipe_id = r.id
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = public.resolve_locale(similar_recipes.locale)
    left join public.taste_scores(similar_recipes.mocktails_only) ts
      on ts.recipe_id = r.id
    where r.id <> v.id
      and r.deleted_at is null
      and (not similar_recipes.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  )
  select s.id, s.name, s.base_name, s.image_url, s.alcoholic_status
  from scored s
  order by s.similarity desc, s.fame_score desc nulls last, s.name asc, s.id asc
  limit least(greatest(coalesce(similar_recipes.page_limit, 6), 1), 12);
$function$;

revoke execute on function public.similar_recipes(uuid, integer, text, boolean) from public;
grant execute on function public.similar_recipes(uuid, integer, text, boolean) to anon, authenticated, service_role;

commit;
