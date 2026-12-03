-- Drink strength estimate (spec 0078 build plan task 1, AC-9, AC-10, AC-11).
--
-- 1. ingredients gains abv (alcoholic categories), volume_role (every other
--    category: 'liquid' or 'garnish'), and strength_reviewed_at. All three
--    start null, meaning not reviewed.
-- 2. fetch_recipe_detail: each ingredients[] item gains abv and volume_role.
--    The new keys live inside the existing ingredients jsonb column, so the
--    return type is unchanged and create or replace keeps the grants.
--    Recreated from 20261201140000_make_it_mocktail.sql (the newest
--    definition), so the spec 0076 swap fields stay.
-- 3. apply_ingredient_strength(proposals jsonb): the reviewed seed's bulk
--    write, service_role only. Fails whole on any unknown id or rule break.
-- 4. admin_set_ingredient_strength(p_id, p_abv, p_volume_role): the admin
--    edit, checked against user_preferences.is_admin inside (the same admin
--    flag admin_set_ingredient_allergens reads).
-- 5. Hand set tracer values for the Negroni's gin, Campari, and sweet
--    vermouth. They do set strength_reviewed_at (the values are reviewed by
--    hand here); the propose script skips them.
--
-- The alcoholic split is public.is_alcoholic_category (spec 0066) everywhere.
--
-- Rollback: supabase/rollbacks/20261202140000_drink_strength_estimate_down.sql
-- Spec: docs/specs/0078-drink-strength-estimate/index.md

begin;

-- 1. Columns ---------------------------------------------------------------------

alter table public.ingredients
  add column abv numeric(4,1) null
    constraint ingredients_abv_check check (abv >= 0 and abv <= 100),
  add column volume_role text null
    constraint ingredients_volume_role_check check (volume_role in ('liquid', 'garnish')),
  add column strength_reviewed_at timestamptz null;

comment on column public.ingredients.abv is
  'Reviewed alcohol by volume, percent. Read only for alcoholic categories; null means not reviewed (spec 0078 AC-9).';
comment on column public.ingredients.volume_role is
  '''liquid'' adds drinkable volume, ''garnish'' (solids, garnishes, ice) adds none. Read only for non alcoholic categories (spec 0078 AC-9).';
comment on column public.ingredients.strength_reviewed_at is
  'Set by apply_ingredient_strength and admin_set_ingredient_strength. Null rows are the propose script''s candidates (spec 0078 AC-10).';

-- 2. fetch_recipe_detail with abv and volume_role --------------------------------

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
  is_community boolean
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
    r.source = 'community' as is_community
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

-- 3. apply_ingredient_strength ----------------------------------------------------

-- proposals: [{ "id": uuid, "abv": number } | { "id": uuid, "volume_role": text }].
-- Every row is checked before anything is written; one bad row raises and the
-- caller's transaction (the RPC call) writes nothing.
create or replace function public.apply_ingredient_strength(proposals jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_id uuid;
  v_category text;
  v_has_abv boolean;
  v_has_role boolean;
  v_abv numeric;
  v_role text;
begin
  if proposals is null or jsonb_typeof(proposals) <> 'array' then
    raise exception 'proposals must be a json array' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(proposals) loop
    if jsonb_typeof(v_item) <> 'object' or jsonb_typeof(v_item -> 'id') <> 'string' then
      raise exception 'each proposal needs an id: %', v_item using errcode = '22023';
    end if;
    v_id := (v_item ->> 'id')::uuid;
    v_has_abv := v_item ? 'abv' and jsonb_typeof(v_item -> 'abv') <> 'null';
    v_has_role := v_item ? 'volume_role' and jsonb_typeof(v_item -> 'volume_role') <> 'null';

    select i.category into v_category from public.ingredients i where i.id = v_id;
    if not found then
      raise exception 'ingredient not found: %', v_id using errcode = 'P0002';
    end if;
    if v_category is null then
      raise exception 'ingredient % has no category', v_id using errcode = '22023';
    end if;
    if v_has_abv = v_has_role then
      raise exception 'ingredient % needs exactly one of abv or volume_role', v_id
        using errcode = '22023';
    end if;

    if public.is_alcoholic_category(v_category) then
      if not v_has_abv then
        raise exception 'ingredient % is alcoholic: give abv, not volume_role', v_id
          using errcode = '22023';
      end if;
      if jsonb_typeof(v_item -> 'abv') <> 'number' then
        raise exception 'abv must be a number for %', v_id using errcode = '22023';
      end if;
      v_abv := (v_item ->> 'abv')::numeric;
      if v_abv < 0 or v_abv > 100 or v_abv <> round(v_abv, 1) then
        raise exception 'abv % out of range or more than one decimal for %', v_abv, v_id
          using errcode = '22023';
      end if;
    else
      if not v_has_role then
        raise exception 'ingredient % is not alcoholic: give volume_role, not abv', v_id
          using errcode = '22023';
      end if;
      v_role := v_item ->> 'volume_role';
      if v_role not in ('liquid', 'garnish') then
        raise exception 'unknown volume_role % for %', v_role, v_id using errcode = '22023';
      end if;
    end if;
  end loop;

  if (select count(*) from jsonb_array_elements(proposals))
     <> (select count(distinct e.value ->> 'id') from jsonb_array_elements(proposals) as e (value)) then
    raise exception 'duplicate ingredient ids in proposals' using errcode = '22023';
  end if;

  -- All rows passed: write them.
  update public.ingredients i
  set
    abv = case when jsonb_typeof(p.value -> 'abv') = 'number'
            then (p.value ->> 'abv')::numeric else i.abv end,
    volume_role = case when jsonb_typeof(p.value -> 'volume_role') = 'string'
            then p.value ->> 'volume_role' else i.volume_role end,
    strength_reviewed_at = now()
  from jsonb_array_elements(proposals) as p (value)
  where i.id = (p.value ->> 'id')::uuid;
end;
$$;

revoke all on function public.apply_ingredient_strength(jsonb) from public, anon, authenticated;
grant execute on function public.apply_ingredient_strength(jsonb) to service_role;

-- 4. admin_set_ingredient_strength ------------------------------------------------

-- Alcoholic category: p_abv (null clears it), p_volume_role must be null.
-- Any other category: p_volume_role (null clears it), p_abv must be null.
-- A null category is refused ("Classify this ingredient first").
create or replace function public.admin_set_ingredient_strength(
  p_id uuid,
  p_abv numeric default null,
  p_volume_role text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category text;
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = auth.uid()
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select i.category into v_category from public.ingredients i where i.id = p_id;
  if not found then
    raise exception 'ingredient not found: %', p_id using errcode = 'P0002';
  end if;
  if v_category is null then
    raise exception 'classify ingredient % first', p_id using errcode = '22023';
  end if;

  if public.is_alcoholic_category(v_category) then
    if p_volume_role is not null then
      raise exception 'ingredient % is alcoholic: set abv, not volume_role', p_id
        using errcode = '22023';
    end if;
    if p_abv is not null and (p_abv < 0 or p_abv > 100 or p_abv <> round(p_abv, 1)) then
      raise exception 'abv % out of range or more than one decimal', p_abv
        using errcode = '22023';
    end if;
    update public.ingredients
    set abv = p_abv, strength_reviewed_at = now()
    where id = p_id;
  else
    if p_abv is not null then
      raise exception 'ingredient % is not alcoholic: set volume_role, not abv', p_id
        using errcode = '22023';
    end if;
    if p_volume_role is not null and p_volume_role not in ('liquid', 'garnish') then
      raise exception 'unknown volume_role %', p_volume_role using errcode = '22023';
    end if;
    update public.ingredients
    set volume_role = p_volume_role, strength_reviewed_at = now()
    where id = p_id;
  end if;
end;
$$;

revoke all on function public.admin_set_ingredient_strength(uuid, numeric, text) from public, anon;
grant execute on function public.admin_set_ingredient_strength(uuid, numeric, text) to authenticated;

-- 5. Tracer values (Negroni) -----------------------------------------------------
-- By id, read from the live catalog on 2026-12-02. A missing id updates nothing.

update public.ingredients i
set abv = t.abv, strength_reviewed_at = now()
from (
  values
    ('c07b391f-f57f-48c1-b880-80c5918cc55c'::uuid, 40.0), -- Gin
    ('2104121e-8931-4cba-909c-fa525264de84'::uuid, 24.0), -- Campari
    ('e595ca2f-5f95-435a-bbd8-d1c121e351ab'::uuid, 16.0)  -- Sweet Vermouth
) as t (id, abv)
where i.id = t.id
  and public.is_alcoholic_category(i.category);

notify pgrst, 'reload schema';

commit;
