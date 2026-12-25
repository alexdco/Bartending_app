-- Strength data upkeep (spec 0096 build plan task 1: AC-1, AC-4, AC-7).
--
-- 1. clear_strength_on_reclass(): a BEFORE UPDATE OF category trigger on
--    ingredients that nulls abv, volume_role, and strength_reviewed_at when
--    the category crosses the alcoholic line (null counts as a crossing). A
--    move within one side keeps all three. It fires for every writer.
-- 2. One time backfill: nulls all three on any row whose stored strength
--    value sits on the wrong side of its category. Reports the count.
-- 3. recipe_ingredients.no_measure_reviewed_at: a person reviewed this line
--    and it truly has no fixed amount. Set only by apply_measure_review.
-- 4. apply_measure_review(fixes jsonb): the reviewed measure file's write,
--    service_role only, all or nothing.
-- 5. fetch_recipe_detail: each ingredients[] item gains no_measure_reviewed.
--    The key lives inside the existing ingredients jsonb column, so the
--    return type is unchanged and create or replace keeps the grants.
--    Recreated from 20261206130000_food_pairings.sql (the newest definition,
--    checked against the live function), so food_pairings and every earlier
--    field stay.
--
-- "A null credit" in the spec is the client's RecipeDetail.credit, which is
-- null exactly when source <> 'community' (spec 0064 AC-16). In SQL that is
-- the source column.
--
-- Rollback: supabase/rollbacks/20261216120000_strength_data_upkeep_down.sql
-- Spec: docs/specs/0096-strength-data-upkeep/index.md

begin;

-- 1. Reclassification trigger (AC-1) -------------------------------------------

create function public.clear_strength_on_reclass()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.category is distinct from new.category
     and (
       old.category is null
       or new.category is null
       or public.is_alcoholic_category(old.category) <> public.is_alcoholic_category(new.category)
     ) then
    new.abv := null;
    new.volume_role := null;
    new.strength_reviewed_at := null;
  end if;
  return new;
end;
$$;

comment on function public.clear_strength_on_reclass() is
  'Nulls abv, volume_role, and strength_reviewed_at when an ingredient''s category crosses '
  'the alcoholic line, so the propose script reviews it again (spec 0096 AC-1).';

revoke all on function public.clear_strength_on_reclass() from public, anon, authenticated;

create trigger ingredients_clear_strength_on_reclass
  before update of category on public.ingredients
  for each row
  execute function public.clear_strength_on_reclass();

-- 2. One time wrong side backfill (AC-1) ---------------------------------------

do $$
declare
  v_count integer;
begin
  update public.ingredients i
  set abv = null, volume_role = null, strength_reviewed_at = null
  where (i.abv is not null and i.category is not null and not public.is_alcoholic_category(i.category))
     or (i.volume_role is not null and public.is_alcoholic_category(i.category));
  get diagnostics v_count = row_count;
  raise notice 'strength backfill: cleared % ingredient(s) with a wrong side value', v_count;
end;
$$;

-- 3. Line mark (AC-4) ----------------------------------------------------------

alter table public.recipe_ingredients
  add column no_measure_reviewed_at timestamptz null;

comment on column public.recipe_ingredients.no_measure_reviewed_at is
  'A person reviewed this line and it truly has no fixed amount. Set only by '
  'apply_measure_review; read only on alcoholic lines with no usable volume (spec 0096 AC-4).';

-- 4. apply_measure_review (AC-7) -----------------------------------------------

-- fixes: [{ recipe_id, ingredient_id, expected_measure (text or null),
--           action: 'measure' | 'noMeasure',
--           measure, amount_value, amount_max_value?, amount_unit (measure only) }]
-- Every row is checked before anything is written; one bad row raises and the
-- call writes nothing.
create function public.apply_measure_review(fixes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_recipe_id uuid;
  v_ingredient_id uuid;
  v_action text;
  v_stored_measure text;
  v_source text;
  v_deleted_at timestamptz;
  v_updated integer := 0;
  v_marked integer := 0;
  v_locked integer := 0;
begin
  if fixes is null or jsonb_typeof(fixes) <> 'array' then
    raise exception 'fixes must be a json array' using errcode = '22023';
  end if;

  -- Check every row first.
  for v_item in select value from jsonb_array_elements(fixes) loop
    if jsonb_typeof(v_item) <> 'object'
       or jsonb_typeof(v_item -> 'recipe_id') is distinct from 'string'
       or jsonb_typeof(v_item -> 'ingredient_id') is distinct from 'string' then
      raise exception 'each fix needs a recipe_id and an ingredient_id: %', v_item
        using errcode = '22023';
    end if;
    v_recipe_id := (v_item ->> 'recipe_id')::uuid;
    v_ingredient_id := (v_item ->> 'ingredient_id')::uuid;
    v_action := v_item ->> 'action';

    if v_action is null or v_action not in ('measure', 'noMeasure') then
      raise exception 'unknown action % for %/%', v_action, v_recipe_id, v_ingredient_id
        using errcode = '22023';
    end if;
    if v_item ? 'expected_measure'
       and jsonb_typeof(v_item -> 'expected_measure') not in ('string', 'null') then
      raise exception 'expected_measure must be text or null for %/%', v_recipe_id, v_ingredient_id
        using errcode = '22023';
    end if;

    select ri.measure, r.source, r.deleted_at
      into v_stored_measure, v_source, v_deleted_at
    from public.recipe_ingredients ri
    join public.recipes r on r.id = ri.recipe_id
    where ri.recipe_id = v_recipe_id and ri.ingredient_id = v_ingredient_id;
    if not found then
      raise exception 'recipe line not found: %/%', v_recipe_id, v_ingredient_id
        using errcode = 'P0002';
    end if;
    if v_source = 'community' or v_deleted_at is not null then
      raise exception 'recipe % is a community or deleted recipe', v_recipe_id
        using errcode = '22023';
    end if;
    if v_stored_measure is distinct from (v_item ->> 'expected_measure') then
      raise exception 'measure for %/% changed since the review file was listed', v_recipe_id, v_ingredient_id
        using errcode = '22023';
    end if;

    if v_action = 'measure' then
      if jsonb_typeof(v_item -> 'measure') is distinct from 'string'
         or btrim(v_item ->> 'measure') = ''
         or jsonb_typeof(v_item -> 'amount_value') is distinct from 'number'
         or (v_item ->> 'amount_value')::numeric <= 0
         or jsonb_typeof(v_item -> 'amount_unit') is distinct from 'string' then
        raise exception 'measure fix for %/% needs measure, amount_value above 0, and amount_unit',
          v_recipe_id, v_ingredient_id using errcode = '22023';
      end if;
      if v_item ? 'amount_max_value'
         and jsonb_typeof(v_item -> 'amount_max_value') <> 'null'
         and (
           jsonb_typeof(v_item -> 'amount_max_value') <> 'number'
           or (v_item ->> 'amount_max_value')::numeric <= (v_item ->> 'amount_value')::numeric
         ) then
        raise exception 'amount_max_value must be a number above amount_value for %/%',
          v_recipe_id, v_ingredient_id using errcode = '22023';
      end if;
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(fixes))
     <> (select count(distinct (e.value ->> 'recipe_id', e.value ->> 'ingredient_id'))
         from jsonb_array_elements(fixes) as e (value)) then
    raise exception 'duplicate recipe lines in fixes' using errcode = '22023';
  end if;

  -- All rows passed: write them.
  with fix as (
    select
      (e.value ->> 'recipe_id')::uuid as recipe_id,
      (e.value ->> 'ingredient_id')::uuid as ingredient_id,
      e.value ->> 'measure' as measure,
      (e.value ->> 'amount_value')::numeric as amount_value,
      (e.value ->> 'amount_max_value')::numeric as amount_max_value,
      e.value ->> 'amount_unit' as amount_unit
    from jsonb_array_elements(fixes) as e (value)
    where e.value ->> 'action' = 'measure'
  ),
  updated as (
    update public.recipe_ingredients ri
    set measure = fix.measure,
        amount_value = fix.amount_value,
        amount_max_value = fix.amount_max_value,
        amount_unit = fix.amount_unit,
        no_measure_reviewed_at = null
    from fix
    where ri.recipe_id = fix.recipe_id and ri.ingredient_id = fix.ingredient_id
    returning ri.recipe_id, ri.ingredient_id
  ),
  dropped as (
    -- The English measure changed, so its translations are stale (AC-8).
    delete from public.recipe_ingredient_translations t
    using updated u
    where t.recipe_id = u.recipe_id and t.ingredient_id = u.ingredient_id
    returning 1
  )
  select (select count(*) from updated) into v_updated;

  with mark as (
    select (e.value ->> 'recipe_id')::uuid as recipe_id,
           (e.value ->> 'ingredient_id')::uuid as ingredient_id
    from jsonb_array_elements(fixes) as e (value)
    where e.value ->> 'action' = 'noMeasure'
  ),
  marked as (
    update public.recipe_ingredients ri
    set no_measure_reviewed_at = now()
    from mark
    where ri.recipe_id = mark.recipe_id and ri.ingredient_id = mark.ingredient_id
    returning 1
  )
  select count(*) into v_marked from marked;

  -- Lock touched catalog recipes so an import can't revert the fix (spec 0056).
  with touched as (
    select distinct (e.value ->> 'recipe_id')::uuid as recipe_id
    from jsonb_array_elements(fixes) as e (value)
  ),
  locked as (
    update public.recipes r
    set admin_locked_at = coalesce(r.admin_locked_at, now())
    from touched
    where r.id = touched.recipe_id and r.source = 'catalog'
    returning 1
  )
  select count(*) into v_locked from locked;

  return jsonb_build_object('updated', v_updated, 'marked', v_marked, 'locked', v_locked);
end;
$$;

comment on function public.apply_measure_review(jsonb) is
  'Writes the reviewed measure file (spec 0096 AC-7): measure fixes in place, no measure '
  'marks, and a catalog lock on touched recipes. All or nothing; service_role only.';

revoke all on function public.apply_measure_review(jsonb) from public, anon, authenticated;
grant execute on function public.apply_measure_review(jsonb) to service_role;

-- 5. fetch_recipe_detail with no_measure_reviewed (AC-4) ------------------------

create or replace function public.fetch_recipe_detail(p_id uuid, p_locale text default 'en'::text)
returns table (
  id uuid,
  name text,
  instructions text,
  image_url text,
  alcoholic_status text,
  glass text,
  difficulty text,
  method text,
  straining text,
  taste_tags text[],
  is_favorited boolean,
  ingredients jsonb,
  is_cocktaildb_recipe boolean,
  drink_style text,
  drink_style_note text,
  bartender_tip text,
  presentation_tip text,
  base_name text,
  mocktail_safe boolean,
  submitted_by_name text,
  is_community boolean,
  based_on jsonb,
  instructions_locale text,
  food_pairings jsonb
)
language sql
stable
set search_path = ''
as $$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    r.id,
    coalesce(rt.name, r.name) as name,
    coalesce(rt.instructions, r.instructions) as instructions,
    r.image_url,
    r.alcoholic_status,
    coalesce(rt.glass, r.glass) as glass,
    r.difficulty,
    r.method,
    r.straining,
    coalesce(
      (
        select array_agg(coalesce(tt.name, t.name) order by t.normalized_name)
        from public.recipe_tags rtags
        join public.tags t on t.id = rtags.tag_id and t.kind = 'taste'
        left join public.tag_translations tt
          on tt.tag_id = t.id and tt.locale = (select locale from resolved_locale)
        where rtags.recipe_id = r.id
      ),
      array[]::text[]
    ) as taste_tags,
    exists (
      select 1 from public.favorites f
      where f.recipe_id = r.id and f.user_id = auth.uid()
    ) as is_favorited,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'ingredient_id', ri.ingredient_id,
            'name', coalesce(it.name, i.name),
            'measure', coalesce(rit.measure, ri.measure),
            'sort_order', ri.sort_order,
            'amount_value', ri.amount_value,
            'amount_max_value', ri.amount_max_value,
            'amount_unit', ri.amount_unit,
            'category', i.category,
            'is_staple', i.is_staple,
            'allergens', i.allergens,
            -- Spec 0078 AC-9: both returned as stored; the estimator reads
            -- abv only on alcoholic lines and volume_role only on the rest.
            'abv', i.abv,
            'volume_role', i.volume_role,
            -- Spec 0096 AC-4: a reviewed "no fixed amount" mark on the line.
            'no_measure_reviewed', ri.no_measure_reviewed_at is not null,
            -- Spec 0076 AC-14: only alcoholic lines (null category included)
            -- carry a review flag and non alcoholic swaps.
            'swaps_reviewed',
              public.is_alcoholic_category(i.category) and i.substitutes_reviewed_at is not null,
            'na_swaps',
              case
                when public.is_alcoholic_category(i.category) then coalesce(
                  (
                    select jsonb_agg(top.swap order by top.rank)
                    from (
                      select
                        s.rank,
                        jsonb_build_object(
                          'substitute_ingredient_id', s.substitute_ingredient_id,
                          'name', coalesce(sit.name, si.name),
                          'ratio', s.ratio,
                          'note', coalesce(st.note, s.note),
                          'category', si.category,
                          'allergens', si.allergens
                        ) as swap
                      from public.ingredient_substitutes s
                      join public.ingredients si on si.id = s.substitute_ingredient_id
                      left join public.ingredient_translations sit
                        on sit.ingredient_id = si.id
                        and sit.locale = (select locale from resolved_locale)
                      left join public.ingredient_substitute_translations st
                        on st.ingredient_id = s.ingredient_id
                        and st.substitute_ingredient_id = s.substitute_ingredient_id
                        and st.locale = (select locale from resolved_locale)
                        and st.source_note_hash = s.note_hash
                      where s.ingredient_id = i.id
                        and not public.is_alcoholic_category(si.category)
                      order by s.rank
                      limit 3
                    ) as top
                  ),
                  '[]'::jsonb
                )
                else '[]'::jsonb
              end
          )
          order by ri.sort_order
        )
        from public.recipe_ingredients ri
        join public.ingredients i on i.id = ri.ingredient_id
        left join public.ingredient_translations it
          on it.ingredient_id = i.id and it.locale = (select locale from resolved_locale)
        left join public.recipe_ingredient_translations rit
          on rit.recipe_id = ri.recipe_id
          and rit.ingredient_id = ri.ingredient_id
          and rit.locale = (select locale from resolved_locale)
        where ri.recipe_id = r.id
      ),
      '[]'::jsonb
    ) as ingredients,
    (r.source = 'catalog' and r.source_id !~ '^custom:') as is_cocktaildb_recipe,
    r.drink_style,
    coalesce(rt.drink_style_note, r.drink_style_note) as drink_style_note,
    coalesce(rt.bartender_tip, r.bartender_tip) as bartender_tip,
    coalesce(rt.presentation_tip, r.presentation_tip) as presentation_tip,
    r.name as base_name,
    -- Spec 0063 AC-6: the one definition of mocktail safe, from the view.
    r.id in (select ms.id from public.mocktail_safe_recipes ms) as mocktail_safe,
    -- Spec 0064 AC-16: read live, null once the account is deleted.
    case when r.source = 'community' then public.recipe_submitted_by_name(r.id) end as submitted_by_name,
    r.source = 'community' as is_community,
    -- Spec 0083 AC-17: the riff credit, only while the original is visible to
    -- the reader (security invoker, so the recipes policy decides).
    (
      select jsonb_build_object('id', b.id, 'name', coalesce(bt.name, b.name), 'base_name', b.name)
      from public.recipes b
      left join public.recipe_translations bt
        on bt.recipe_id = b.id and bt.locale = (select locale from resolved_locale)
      where b.id = r.based_on_recipe_id
        and b.deleted_at is null
    ) as based_on,
    -- Spec 0084 AC-4: the language the instructions text is written in, so
    -- glossary terms are matched and explained in that language.
    case
      when (select locale from resolved_locale) <> 'en'
        and nullif(btrim(rt.instructions), '') is not null
        then (select locale from resolved_locale)
      else 'en'
    end as instructions_locale,
    -- Spec 0085 AC-1, AC-2: ranked foods in the page locale, English name
    -- when the locale has no translation row; [] when the recipe has none.
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.food_id,
            'name', coalesce(t.name, f.name),
            'position', p.position
          )
          order by p.position
        )
        from public.recipe_food_pairings p
        join public.pairing_foods f on f.id = p.food_id
        left join public.pairing_food_translations t
          on t.food_id = f.id and t.locale = (select locale from resolved_locale)
        where p.recipe_id = r.id
      ),
      '[]'::jsonb
    ) as food_pairings
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

commit;
