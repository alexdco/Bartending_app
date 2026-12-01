-- Rollback for 20261201140000_make_it_mocktail.sql (spec 0076, task 2).
-- Restores fetch_recipe_detail as defined in
-- 20261122120000_user_submitted_recipes.sql (no swaps_reviewed, no
-- na_swaps), removes every swap at rank 6 to 8, deletes the twelve non
-- alcoholic ingredients (their swap rows and translations cascade), and puts
-- the rank check back to 1 to 5.
--
-- Not undone: the substitutes_reviewed_at reset. The old review dates are
-- gone; the affected ingredients simply read as not reviewed, which is the
-- safe state (Quick Build makes no "No good substitute" claim for them).
--
-- If a recipe or a user's pantry already uses one of the twelve ingredients,
-- the delete fails on that foreign key and the whole rollback stops. Check
-- first with:
--   select i.name from public.ingredients i
--   where i.name like 'Non alcoholic %' and i.category = 'other';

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
            'allergens', i.allergens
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
    r.id in (select ms.id from public.mocktail_safe_recipes ms) as mocktail_safe,
    case when r.source = 'community' then public.recipe_submitted_by_name(r.id) end as submitted_by_name,
    r.source = 'community' as is_community
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

delete from public.ingredient_substitutes where rank > 5;

delete from public.ingredients
where category = 'other'
  and name in (
    'Non alcoholic gin',
    'Non alcoholic whiskey',
    'Non alcoholic white rum',
    'Non alcoholic dark rum',
    'Non alcoholic tequila',
    'Non alcoholic bitter aperitif',
    'Non alcoholic sweet vermouth',
    'Non alcoholic dry vermouth',
    'Non alcoholic orange liqueur',
    'Non alcoholic sparkling wine',
    'Non alcoholic beer',
    'Non alcoholic aromatic bitters'
  );

alter table public.ingredient_substitutes
  drop constraint ingredient_substitutes_rank_check;

alter table public.ingredient_substitutes
  add constraint ingredient_substitutes_rank_check
    check (rank between 1 and 5);

comment on column public.ingredient_substitutes.rank is null;

notify pgrst, 'reload schema';

commit;
