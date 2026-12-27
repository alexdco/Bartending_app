-- Spec 0106 task 1 (migration A): ingredient price tiers for the starter kit budget choice.
--
-- 1. ingredients.price_tier: budget, mid, or premium; null means not reviewed.
--    The bands (AC-1): typical US shelf price of the common retail bottle,
--    budget under $20, mid range $20 to $40, premium above $40.
-- 2. starter_kit_catalog: each ingredients[] item gains price_tier, in both
--    kits. Built on the split branches body (20261225120000); same signature,
--    volatility, security invoker, search_path, and grants (create or replace
--    keeps them), and the public read from 20261215120000 still holds.
-- 3. apply_ingredient_price_tiers(proposals jsonb): the reviewed seed's bulk
--    write, service role only. Fails whole on an unknown, staple, or non
--    alcoholic id, or an invalid tier; writes only rows still null.
-- 4. Hand set tracer tiers for the live top 6 Any price kit bottles (read
--    from starter_kit_catalog with an empty pantry on 2026-12-26, values
--    confirmed by the engineer). The propose script skips them (not null).
--
-- Rollback: supabase/rollbacks/20261226140000_starter_kit_budget_tier_down.sql
-- Spec: docs/specs/0106-starter-kit-budget-tier/index.md

begin;

-- 1. Column ----------------------------------------------------------------------

alter table public.ingredients
  add column price_tier text null
    constraint ingredients_price_tier_check check (price_tier in ('budget', 'mid', 'premium'));

comment on column public.ingredients.price_tier is
  'Spec 0106: reviewed typical US price of the common retail bottle (750 ml for spirits, '
  'liqueurs, and wine): budget under $20, mid $20 to $40, premium above $40. Null means not '
  'reviewed. Written only by apply_ingredient_price_tiers and admins, so non null means reviewed.';

-- 2. starter_kit_catalog with price_tier -----------------------------------------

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
      i.name as base_name,
      i.price_tier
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
         jsonb_build_object(
           'id', ir.id,
           'name', ir.name,
           'base_name', ir.base_name,
           'price_tier', ir.price_tier
         )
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
  'Each kit has its own lines query, so neither plans the other''s filters. '
  'Spec 0106: each ingredient carries price_tier (null when not reviewed).';

-- 3. apply_ingredient_price_tiers ------------------------------------------------

-- proposals: [{ "id": uuid, "price_tier": "budget" | "mid" | "premium" }].
-- Every row is checked before anything is written; one bad row raises and the
-- caller's transaction (the RPC call) writes nothing. Rows already priced
-- (an admin edit since the propose run) are skipped, never overwritten.
create or replace function public.apply_ingredient_price_tiers(proposals jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_tier text;
  v_seen uuid[] := '{}';
  v_ids uuid[] := '{}';
  v_tiers text[] := '{}';
  v_is_staple boolean;
  v_category text;
  v_written integer;
begin
  if proposals is null or jsonb_typeof(proposals) <> 'array' then
    raise exception 'proposals must be a json array' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(proposals) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'id') is distinct from 'string'
       or jsonb_typeof(v_item -> 'price_tier') is distinct from 'string' then
      raise exception 'each proposal needs a string id and price_tier: %', v_item
        using errcode = '22023';
    end if;
    begin
      v_id := (v_item ->> 'id')::uuid;
    exception when invalid_text_representation then
      raise exception 'invalid ingredient id: %', v_item ->> 'id' using errcode = '22023';
    end;
    v_tier := v_item ->> 'price_tier';

    if v_tier not in ('budget', 'mid', 'premium') then
      raise exception 'unknown price_tier % for %', v_tier, v_id using errcode = '22023';
    end if;
    if v_id = any (v_seen) then
      raise exception 'duplicate ingredient id: %', v_id using errcode = '22023';
    end if;
    v_seen := v_seen || v_id;

    select i.is_staple, i.category into v_is_staple, v_category
    from public.ingredients i
    where i.id = v_id;
    if not found then
      raise exception 'ingredient not found: %', v_id using errcode = '22023';
    end if;
    if v_is_staple then
      raise exception 'ingredient % is a staple', v_id using errcode = '22023';
    end if;
    if not public.is_alcoholic_category(v_category) then
      raise exception 'ingredient % is not alcoholic', v_id using errcode = '22023';
    end if;

    v_ids := v_ids || v_id;
    v_tiers := v_tiers || v_tier;
  end loop;

  update public.ingredients i
  set price_tier = t.price_tier
  from unnest(v_ids, v_tiers) as t (id, price_tier)
  where i.id = t.id
    and i.price_tier is null;
  get diagnostics v_written = row_count;

  return jsonb_build_object(
    'written', v_written,
    'skipped', coalesce(array_length(v_ids, 1), 0) - v_written
  );
end;
$$;

comment on function public.apply_ingredient_price_tiers(jsonb) is
  'Spec 0106 AC-3: writes reviewed price tiers to unpriced non staple alcoholic ingredients. '
  'All or nothing; returns { written, skipped }. Service role only.';

revoke all on function public.apply_ingredient_price_tiers(jsonb) from public, anon, authenticated;
grant execute on function public.apply_ingredient_price_tiers(jsonb) to service_role;

-- 4. Tracer tiers ----------------------------------------------------------------

update public.ingredients i
set price_tier = t.price_tier
from (
  values
    ('c07b391f-f57f-48c1-b880-80c5918cc55c'::uuid, 'mid'),    -- Gin
    ('54451fab-5bb1-4adc-98ed-9017e78aa609'::uuid, 'budget'), -- Vodka
    ('9d945d92-9ba1-4ce9-91cb-2c9883cdd38d'::uuid, 'budget'), -- Triple Sec
    ('11cae9b9-bb70-4dbb-863a-c2d1381203f1'::uuid, 'budget'), -- Light Rum
    ('53415594-e791-406f-b6e7-24286d147450'::uuid, 'mid'),    -- Tequila
    ('c4f0b968-5c08-4240-851a-05ca355616fc'::uuid, 'budget')  -- Dry Vermouth
) as t (id, price_tier)
where i.id = t.id;

commit;
