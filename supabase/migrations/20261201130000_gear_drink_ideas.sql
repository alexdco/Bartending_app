-- Spec 0075 (filter by glassware and tools), build task 3:
-- match_recipes_to_pantry with use_gear, for pantry drink ideas.
-- Spec: docs/specs/0075-filter-glassware-tools/index.md
--
-- The body is copied unchanged from its latest migration
-- (20261119150000_mocktails_only_lists.sql, the live definition on
-- 2026-12-01), adding only the use_gear parameter (last, default false), the
-- three gear columns, and the gear filter beside mocktails_only, before
-- order by ... limit/offset. A new argument list and return type needs a drop
-- and create. use_gear defaults to false, so callers that omit it get the
-- same rows as before, with the new columns null and hidden_by_gear 0 (AC-5).
-- The gear rules (AC-3, AC-6, AC-7, AC-11) match search_recipes in
-- 20261201120000_gear_search.sql.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261201130000_gear_drink_ideas_down.sql.
-- Checks: supabase/tests/gear_drink_ideas_check.sql.

begin;

drop function public.match_recipes_to_pantry(real, integer, integer, text, boolean);

create function public.match_recipes_to_pantry(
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
set search_path = ''
as $function$
declare
  resolved_locale text;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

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
      gr.only_my_gear as gear_only_my_gear
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join recipe_missing rm on rm.recipe_id = r.id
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
  order by f.missing_ratio asc, f.name asc, f.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
end;
$function$;

revoke execute on function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean) from public;
grant execute on function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
