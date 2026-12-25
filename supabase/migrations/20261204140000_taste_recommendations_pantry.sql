-- Spec 0081 (taste based discovery), build task 4: the taste term in
-- recommend_recipes (AC-12) and match_recipes_to_pantry (AC-13).
-- Spec: docs/specs/0081-taste-based-discovery/index.md
--
-- Both bodies are copied unchanged from the live definitions (checked on
-- 2026-12-04; latest files 20261119150000_mocktails_only_lists.sql and
-- 20261201130000_gear_drink_ideas.sql), adding only the taste terms. The
-- argument lists and return types are unchanged, so these are create or
-- replace and the grants stay.
--
-- recommend_recipes: the ingredient grouping moves into an overlap CTE with
-- no having clause; the taste score is joined per recipe after it (counted
-- once), score = overlap + 0.5 * taste, and a recipe is a scored candidate
-- when overlap > 0 or taste > 0. With no profile taste_scores returns no
-- rows, so every taste term is 0 and the rows, scores, and order are exactly
-- the old ones (AC-15).
--
-- match_recipes_to_pantry: the taste score is joined in the scoring step,
-- before the gear flags. The order gains two profile gated terms ahead of the
-- old ones: missing_count ascending, then taste descending. With no profile
-- both are null for every row, so the order is exactly the old one (AC-15).
-- A recipe with no mapped axes scores 0 (coalesce), never null, so it sits
-- between liked and disliked drinks rather than last.
--
-- Taste never filters (AC-16): it only appears in score and order by.
--
-- Applied by hand in the dashboard SQL editor, after
-- 20261204120000_taste_profile.sql. Rollback:
-- supabase/rollbacks/20261204140000_taste_recommendations_pantry_down.sql.
-- Checks: supabase/tests/taste_discovery_check.sql.

begin;

create or replace function public.recommend_recipes(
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
  base_name text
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
    select s.id, s.name, s.image_url, s.alcoholic_status, s.score, s.base_name
    from scored s
    order by s.score desc, s.name asc, s.id asc
    limit least(greatest(page_limit, 1), 50)
    offset greatest(page_offset, 0)
  ),
  fallback_page as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status, 0::real as score,
           r.name as base_name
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

create or replace function public.match_recipes_to_pantry(
  max_ratio real default 0.25,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  mocktails_only boolean default false,
  use_gear boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  missing_ratio real,
  missing_ingredients jsonb,
  base_name text,
  missing_tool text,
  missing_glass_family text,
  hidden_by_gear integer
)
language plpgsql
stable
set search_path to ''
as $function$
declare
  resolved_locale text;
  has_taste_profile boolean;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  -- Spec 0081 AC-13: gates both taste order terms. Without a profile they
  -- are null for every row, so the order is exactly today's (AC-15).
  has_taste_profile := exists (
    select 1 from public.my_taste_weights(match_recipes_to_pantry.mocktails_only)
  );

  return query
  with recipe_totals as (
    -- total_count still counts every line, so "x of y" describes the whole
    -- recipe; a recipe made only of staples is excluded below.
    select
      ri.recipe_id,
      count(*) as total_count,
      count(*) filter (where not i.is_staple) as non_staple_count
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    group by ri.recipe_id
  ),
  recipe_missing as (
    select
      ri.recipe_id,
      count(*) filter (where pi.ingredient_id is null and not i.is_staple) as missing_count,
      jsonb_agg(
        jsonb_build_object('id', i.id, 'name', coalesce(it.name, i.name))
        order by coalesce(it.name, i.name) asc
      ) filter (where pi.ingredient_id is null and not i.is_staple) as missing_ingredients
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = resolved_locale
    left join public.pantry_items pi
      on pi.ingredient_id = ri.ingredient_id
      and pi.user_id = auth.uid()
      -- Spec 0063 AC-7: in the mode, pantry rows outside the visible
      -- ingredients are ignored by matching.
      and (not match_recipes_to_pantry.mocktails_only
           or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
    group by ri.recipe_id
  ),
  -- Spec 0075: the caller's gear, one row. No user_gear row, use_gear
  -- false, or a null group: that group is unset and labels nothing (AC-5).
  gear as (
    select g.tools, g.glass_families, coalesce(g.only_my_gear, false) as only_my_gear
    from (select 1) as one
    left join public.user_gear g
      on match_recipes_to_pantry.use_gear
      and g.user_id = (select auth.uid())
  ),
  scored as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.image_url,
      r.alcoholic_status,
      (rm.missing_count::real / rt2.total_count::real) as missing_ratio,
      coalesce(rm.missing_ingredients, '[]'::jsonb) as missing_ingredients,
      r.name as base_name,
      -- AC-3: a tool is missing when one is needed, tools is set, and the
      -- user lacks it; a shaker also covers the mixing glass.
      case
        when gr.tools is null then null
        when public.required_tool_of(r.method) is null then null
        when public.required_tool_of(r.method) = any (gr.tools) then null
        when public.required_tool_of(r.method) = 'mixing_glass'
             and 'shaker' = any (gr.tools) then null
        else public.required_tool_of(r.method)
      end as gear_missing_tool,
      -- AC-6: a glass family is missing when glass_families is set and
      -- lacks the recipe's family.
      case
        when gr.glass_families is null then null
        when public.glass_family_of(r.glass) = any (gr.glass_families) then null
        else public.glass_family_of(r.glass)
      end as gear_missing_glass_family,
      gr.only_my_gear as gear_only_my_gear,
      -- Spec 0081 AC-13: the two profile gated order terms.
      case when has_taste_profile then rm.missing_count end as taste_missing_count,
      case when has_taste_profile then coalesce(ts.score, 0) end as taste_score
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join recipe_missing rm on rm.recipe_id = r.id
    left join public.taste_scores(match_recipes_to_pantry.mocktails_only) ts
      on ts.recipe_id = r.id
    cross join gear gr
    where r.deleted_at is null
      and rt2.non_staple_count > 0
      and (
        (rm.missing_count::real / rt2.total_count::real) <= max_ratio
        or rm.missing_count = 1
      )
      -- Spec 0063 AC-5: filtered before limit and offset.
      and (not match_recipes_to_pantry.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  ),
  -- AC-7: with only_my_gear on and tools set, a recipe needing a missing
  -- tool is hidden, before limit and offset. Glass never hides.
  flagged as (
    select s.*, (s.gear_only_my_gear and s.gear_missing_tool is not null) as gear_hidden
    from scored s
  )
  select f.id, f.name, f.image_url, f.alcoholic_status, f.missing_ratio, f.missing_ingredients, f.base_name,
         f.gear_missing_tool, f.gear_missing_glass_family,
         -- AC-11: rows the gear filter removed from the whole unpaged result.
         (select count(*) from flagged h where h.gear_hidden)::integer
  from flagged f
  where not f.gear_hidden
  order by f.taste_missing_count asc nulls first,
           f.taste_score desc nulls last,
           f.missing_ratio asc, f.name asc, f.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
end;
$function$;

commit;
