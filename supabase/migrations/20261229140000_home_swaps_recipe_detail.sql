-- Spec 0111 slice 1: home swaps on the recipe page.
-- Spec: docs/specs/0111-swaps-for-home-users/index.md
--
-- fetch_recipe_detail replaced in place (same signature, same columns) from
-- 20261228140000_creator_pages.sql, the latest definition. The only change is
-- a new `swaps` key on every ingredient line (AC-1): every reviewed swap of
-- the line's ingredient in rank order (the table caps ranks at 5), localized
-- name and note (note only while its hash matches), category and allergens.
-- Unreviewed ingredients and staple lines get []. na_swaps is unchanged.

begin;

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
  food_pairings jsonb,
  creator_public_id text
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
              end,
            -- Spec 0111 AC-1: every reviewed swap, any category, for home
            -- users. The apps apply the alcohol rule and the 3 item cap.
            'swaps',
              case
                when i.substitutes_reviewed_at is not null and not i.is_staple then coalesce(
                  (
                    select jsonb_agg(
                      jsonb_build_object(
                        'substitute_ingredient_id', s.substitute_ingredient_id,
                        'name', coalesce(sit.name, si.name),
                        'ratio', s.ratio,
                        'note', coalesce(st.note, s.note),
                        'category', si.category,
                        'allergens', si.allergens
                      )
                      order by s.rank
                    )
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
    ) as food_pairings,
    -- Spec 0110 AC-4, AC-11: the creator page id only while that page is
    -- shown to this viewer (owner or public), decided by
    -- creator_page_visibility through the definer helper.
    case when r.source = 'community' then public.recipe_creator_public_id(r.id) end as creator_public_id
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

revoke all on function public.fetch_recipe_detail(uuid, text) from public;
grant execute on function public.fetch_recipe_detail(uuid, text) to anon, authenticated, service_role;

commit;
