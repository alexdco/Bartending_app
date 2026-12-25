-- Spec 0077: the starter kit catalog, the recipe to ingredient map the shared
-- buildStarterKit greedy pick runs over. Read only; no schema change.
--
-- Bar kit (mocktails_only false, AC-2): lines are non staple ALCOHOLIC lines of
-- live recipes (public.is_alcoholic_category, so a null or unknown category
-- counts as alcoholic). Non alcoholic lines are assumed on hand, so they are
-- left out, and a recipe left with no line drops out of the catalog.
--
-- Mocktail kit (mocktails_only true, AC-3): recipes in mocktail_safe_recipes,
-- lines whose ingredient is in mocktail_visible_ingredients (non staple).
-- Nothing is assumed on hand.
--
-- `ingredients` is exactly the ids that appear in some returned recipe, so the
-- client's candidate set is simply "catalog ingredients minus the pantry".

create function public.starter_kit_catalog(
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
  result jsonb;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  with lines as (
    -- distinct: a recipe listing an ingredient twice needs it once.
    select distinct ri.recipe_id, ri.ingredient_id
    from public.recipe_ingredients ri
    join public.recipes r on r.id = ri.recipe_id
    join public.ingredients i on i.id = ri.ingredient_id
    where r.deleted_at is null
      and not i.is_staple
      and (
        case
          when starter_kit_catalog.mocktails_only then
            r.id in (select ms.id from public.mocktail_safe_recipes ms)
            and i.id in (select v.id from public.mocktail_visible_ingredients v)
          else
            public.is_alcoholic_category(i.category)
        end
      )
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
  'mocktail safe recipes and visible ingredients. Read only, security invoker.';

revoke execute on function public.starter_kit_catalog(text, boolean) from public;
grant execute on function public.starter_kit_catalog(text, boolean)
  to anon, authenticated, service_role;
