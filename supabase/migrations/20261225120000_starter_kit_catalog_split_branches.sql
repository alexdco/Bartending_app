-- Spec 0095 follow up: starter_kit_catalog plans each kit on its own.
--
-- Why: the old body filtered lines with one CASE on the mocktails_only
-- parameter. PL/pgSQL reuses a generic plan, where the parameter is unknown,
-- so the planner cannot drop the unused branch. The CASE then reads both
-- recipes and ingredients, which turns it into a join filter: is_alcoholic_category
-- ran on every recipe line (about 3,200) instead of every ingredient (958),
-- and both mocktail views were planned on every call. Measured as anon on the
-- live project (2026-12-24): 40 ms planning and 265 ms execution with the
-- CASE, against 3 ms and 14 ms for the bar branch on its own. The public
-- /best-starter-bottles build prerenders every locale at once, and those
-- calls together passed anon's 3 second statement timeout (57014), failing
-- a Vercel build.
--
-- Now each kit has its own plain query for its lines, chosen by IF, and one
-- shared statement builds the payload from the line pairs, so the two kits
-- cannot drift in shape. Same signature, result, volatility, security
-- invoker, search_path, and grants (create or replace keeps them). Still
-- callable with no session (20261215120000_starter_kit_catalog_public_read.sql).
-- Rollback: supabase/rollbacks/20261225120000_starter_kit_catalog_split_branches_down.sql

create or replace function public.starter_kit_catalog(
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  resolved_locale text;
  line_recipe_ids uuid[];
  line_ingredient_ids uuid[];
  result jsonb;
begin
  resolved_locale := public.resolve_locale(locale);

  -- The counted lines, one pair per recipe and ingredient (distinct: a recipe
  -- listing an ingredient twice needs it once). Staples are never counted.
  if starter_kit_catalog.mocktails_only then
    -- Mocktail kit: mocktail safe recipes and visible ingredients.
    select
      coalesce(array_agg(l.recipe_id), '{}'),
      coalesce(array_agg(l.ingredient_id), '{}')
    into line_recipe_ids, line_ingredient_ids
    from (
      select distinct ri.recipe_id, ri.ingredient_id
      from public.recipe_ingredients ri
      join public.recipes r on r.id = ri.recipe_id
      join public.ingredients i on i.id = ri.ingredient_id
      where r.deleted_at is null
        and not i.is_staple
        and r.id in (select ms.id from public.mocktail_safe_recipes ms)
        and i.id in (select v.id from public.mocktail_visible_ingredients v)
    ) l;
  else
    -- Bar kit: non staple alcoholic lines only (mixers are assumed).
    select
      coalesce(array_agg(l.recipe_id), '{}'),
      coalesce(array_agg(l.ingredient_id), '{}')
    into line_recipe_ids, line_ingredient_ids
    from (
      select distinct ri.recipe_id, ri.ingredient_id
      from public.recipe_ingredients ri
      join public.recipes r on r.id = ri.recipe_id
      join public.ingredients i on i.id = ri.ingredient_id
      where r.deleted_at is null
        and not i.is_staple
        and public.is_alcoholic_category(i.category)
    ) l;
  end if;

  with lines as (
    select l.recipe_id, l.ingredient_id
    from unnest(line_recipe_ids, line_ingredient_ids) as l(recipe_id, ingredient_id)
  ),
  recipe_rows as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.name as base_name,
      r.fame_score,
      array_agg(l.ingredient_id order by l.ingredient_id) as ingredient_ids
    from lines l
    join public.recipes r on r.id = l.recipe_id
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    group by r.id, rt.name, r.name, r.fame_score
  ),
  ingredient_rows as (
    select
      i.id,
      coalesce(it.name, i.name) as name,
      i.name as base_name
    from public.ingredients i
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = resolved_locale
    where i.id in (select l.ingredient_id from lines l)
  )
  select jsonb_build_object(
    'recipes',
    coalesce(
      (select jsonb_agg(
         jsonb_build_object(
           'id', rr.id,
           'name', rr.name,
           'base_name', rr.base_name,
           'fame_score', rr.fame_score,
           'ingredient_ids', to_jsonb(rr.ingredient_ids)
         )
         order by rr.id
       ) from recipe_rows rr),
      '[]'::jsonb
    ),
    'ingredients',
    coalesce(
      (select jsonb_agg(
         jsonb_build_object('id', ir.id, 'name', ir.name, 'base_name', ir.base_name)
         order by ir.id
       ) from ingredient_rows ir),
      '[]'::jsonb
    )
  )
  into result;

  return result;
end;
$function$;

comment on function public.starter_kit_catalog(text, boolean) is
  'Spec 0077: counted recipes and candidate ingredients for the home bar starter kit. '
  'Bar kit keeps only non staple alcoholic lines (mixers assumed); mocktail kit keeps '
  'mocktail safe recipes and visible ingredients. Read only, security invoker. '
  'Spec 0095: callable with no session, for the public best starter bottles page. '
  'Each kit has its own lines query, so neither plans the other''s filters.';
