-- Make it a mocktail (spec 0076 build plan task 2).
--
-- 1. Twelve generic non alcoholic ingredients (AC-13), category 'other',
--    allergens null, with category_source_name_hash set so
--    classify-ingredients leaves them alone (they are also pinned in
--    catalogOverrides.json ingredientCategories). Rerunnable: on conflict on
--    normalized_name does nothing.
-- 2. ingredient_substitutes.rank accepts 1 to 8 (AC-14): bar swaps 1 to 5,
--    non alcoholic swaps 6 to 8 (AC-17).
-- 3. Resets substitutes_reviewed_at on alcoholic ingredients that were
--    reviewed but have no swap rows (AC-13): that review predates the non
--    alcoholic options, so it no longer backs a "No good swap" claim.
-- 4. fetch_recipe_detail: each ingredients[] item gains swaps_reviewed and
--    na_swaps (AC-14). The new keys live inside the existing ingredients
--    jsonb column, so the return type is unchanged and create or replace
--    keeps the grants.
-- 5. Hand written tracer swaps for the Negroni (gin, Campari, sweet
--    vermouth). They do not set substitutes_reviewed_at; the seed replaces
--    them (build plan task 7).
--
-- Rollback: supabase/rollbacks/20261201140000_make_it_mocktail_down.sql
-- Check: supabase/tests/make_it_mocktail_check.sql
-- Spec: docs/specs/0076-make-it-mocktail/index.md

begin;

-- 1. Non alcoholic ingredients ---------------------------------------------------

insert into public.ingredients (name, category, category_source_name_hash, is_staple, allergens)
select
  n.name,
  'other',
  encode(sha256(convert_to(n.name, 'UTF8')), 'hex'),
  false,
  null
from (
  values
    ('Non alcoholic gin'),
    ('Non alcoholic whiskey'),
    ('Non alcoholic white rum'),
    ('Non alcoholic dark rum'),
    ('Non alcoholic tequila'),
    ('Non alcoholic bitter aperitif'),
    ('Non alcoholic sweet vermouth'),
    ('Non alcoholic dry vermouth'),
    ('Non alcoholic orange liqueur'),
    ('Non alcoholic sparkling wine'),
    ('Non alcoholic beer'),
    ('Non alcoholic aromatic bitters')
) as n (name)
on conflict (normalized_name) do nothing;

-- 2. Rank 1 to 8 -----------------------------------------------------------------

alter table public.ingredient_substitutes
  drop constraint ingredient_substitutes_rank_check;

alter table public.ingredient_substitutes
  add constraint ingredient_substitutes_rank_check
    check (rank between 1 and 8);

comment on column public.ingredient_substitutes.rank is
  '1 to 8, unique per ingredient. Bar swaps take 1 to 5, swaps to a non alcoholic ingredient take 6 to 8, so Quick Build''s top 3 stay like for like (spec 0076 AC-17).';

-- 3. Review reset ----------------------------------------------------------------

update public.ingredients i
set substitutes_reviewed_at = null
where i.substitutes_reviewed_at is not null
  and public.is_alcoholic_category(i.category)
  and not exists (
    select 1 from public.ingredient_substitutes s where s.ingredient_id = i.id
  );

-- 4. fetch_recipe_detail with swaps_reviewed and na_swaps -------------------------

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

-- 5. Tracer swaps (Negroni) ------------------------------------------------------
-- Looked up by name; a name missing from the catalog just inserts nothing.

with swaps (ingredient_name, substitute_name, rank, ratio, note) as (
  values
    ('Gin', 'Non alcoholic gin', 6, 1.00, 'Look for a juniper forward bottle'),
    ('Campari', 'Non alcoholic bitter aperitif', 6, 1.00, 'Keeps the bitter orange edge'),
    ('Sweet Vermouth', 'Non alcoholic sweet vermouth', 6, 1.00, null)
),
resolved as (
  select o.id as ingredient_id, s.id as substitute_ingredient_id, w.rank, w.ratio, w.note
  from swaps w
  join public.ingredients o on o.name = w.ingredient_name
  join public.ingredients s on s.name = w.substitute_name
)
insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank, ratio, note)
select ingredient_id, substitute_ingredient_id, rank, ratio, note
from resolved
on conflict (ingredient_id, substitute_ingredient_id) do nothing;

notify pgrst, 'reload schema';

commit;
