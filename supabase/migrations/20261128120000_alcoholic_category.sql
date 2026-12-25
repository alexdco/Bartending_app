-- Spec 0066 (wine, beer, and sake ingredient category), build plan step 3:
-- the wider category constraint, the one SQL alcohol rule, both mocktail
-- views and fetch_bar_service_data routed through it, and the tracer row.
-- Spec: docs/specs/0066-wine-beer-sake-category/index.md
--
-- Apply only after the shared TS rule (packages/shared/src/ingredientCategory.ts)
-- is live on web and in an EAS Update on the current runtime (AC-11).
--
-- Checked on the live project 2026-11-28: the category constraint is named
-- ingredients_category_check; fetch_bar_service_data matches its body in
-- 20261123130000_ingredient_substitutes.sql, so it is copied from there and
-- only the two alcohol_free branches change; the tracer Champagne row
-- (a8d283b2-46d4-4aa4-bbcc-8b141256202b) is 'spirit'.
--
-- Null categories now count as alcoholic in both views and in standalone
-- house recipe alcohol_free; that change arrives with this migration (AC-11).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261128120000_alcoholic_category_down.sql.
-- Checks: supabase/tests/alcoholic_category_check.sql,
-- supabase/tests/mocktails_only_check.sql,
-- supabase/tests/mocktails_only_lists_check.sql.

begin;

-- 1. Constraint (AC-1): adds wine_beer. About 500 rows, so validated directly.
alter table public.ingredients drop constraint ingredients_category_check;
alter table public.ingredients add constraint ingredients_category_check
  check (category is null or category in ('spirit', 'liqueur', 'wine_beer', 'citrus', 'other'));

comment on column public.ingredients.category is
  'spirit, liqueur, wine_beer (unfortified wine, sparkling wine, beer, hard cider, sake, mead), '
  'citrus, other, or null (not classified yet). Fortified and aromatized wines and bitters are '
  'liqueur. Whether a category is alcoholic is decided only by public.is_alcoholic_category (spec 0066).';

-- 2. The one SQL alcohol rule (AC-2). Its TS twin is isAlcoholicCategory in
-- packages/shared/src/ingredientCategory.ts; both test files pin the same
-- truth table.
create function public.is_alcoholic_category(category text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select category is null or category not in ('citrus', 'other');
$$;

comment on function public.is_alcoholic_category(text) is
  'True for spirit, liqueur, wine_beer, null, and any unknown value: null and unknown values '
  'count as alcoholic on purpose (fail closed). Only citrus and other are not alcoholic. '
  'Mirrors isAlcoholicCategory in packages/shared (spec 0066 AC-2).';

revoke all on function public.is_alcoholic_category(text) from public;
grant execute on function public.is_alcoholic_category(text) to anon, authenticated, service_role;

-- 3. Mocktail views (AC-4), same columns, now on the helper.
create or replace view public.mocktail_safe_recipes
with (security_invoker = true)
as
  select r.id
  from public.recipes r
  where r.deleted_at is null
    and r.alcoholic_status = 'non_alcoholic'
    and not exists (
      select 1
      from public.recipe_ingredients ri
      join public.ingredients i on i.id = ri.ingredient_id
      where ri.recipe_id = r.id
        and public.is_alcoholic_category(i.category)
    );

create or replace view public.mocktail_visible_ingredients
with (security_invoker = true)
as
  select ri.ingredient_id as id
  from public.recipe_ingredients ri
  join public.mocktail_safe_recipes ms on ms.id = ri.recipe_id
  union
  select i.id
  from public.ingredients i
  where i.is_staple
    and not public.is_alcoholic_category(i.category);

-- Same read only grants as 20261119140000.
revoke all on public.mocktail_safe_recipes, public.mocktail_visible_ingredients
  from public, anon, authenticated;
grant select on public.mocktail_safe_recipes, public.mocktail_visible_ingredients
  to anon, authenticated, service_role;

-- 4. fetch_bar_service_data (AC-5): same signature and shape.
create or replace function public.fetch_bar_service_data(p_bar_id uuid)
returns table (
  menu jsonb,
  house_recipes jsonb,
  stock_86 jsonb,
  substitutes jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.jwt() ->> 'is_anonymous') = 'true'
    or not exists (
      select 1 from public.bar_members
      where bar_id = p_bar_id and user_id = auth.uid()
    )
  then
    raise exception 'not a member of this bar' using errcode = '42501';
  end if;

  return query
  select
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', bmi.id,
            'bar_recipe_id', bmi.bar_recipe_id,
            'name', br.name,
            'sort_order', bmi.sort_order,
            'active', bmi.active
          )
          order by bmi.sort_order
        )
        from public.bar_menu_items bmi
        join public.bar_recipes br on br.id = bmi.bar_recipe_id
        where bmi.bar_id = p_bar_id and br.deleted_at is null
      ),
      '[]'::jsonb
    ) as menu,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', br.id,
            'base_recipe_id', br.base_recipe_id,
            'name', br.name,
            'method', br.method,
            'straining', br.straining,
            'instructions', br.instructions,
            'glass', br.glass,
            'ice', br.ice,
            'garnish', br.garnish,
            -- Spec 0066 AC-5: a based house recipe is alcohol free only when
            -- its base recipe is mocktail safe (so a base mislabeled
            -- non_alcoholic that uses champagne is not); a standalone one is
            -- alcohol free when no ingredient is alcoholic under the helper
            -- (null counts as alcoholic). No ingredients stays true.
            'alcohol_free', case
              when br.base_recipe_id is not null then exists (
                select 1
                from public.mocktail_safe_recipes ms
                where ms.id = br.base_recipe_id
              )
              else not exists (
                select 1
                from public.bar_recipe_ingredients bri
                join public.ingredients i on i.id = bri.ingredient_id
                where bri.bar_recipe_id = br.id
                  and public.is_alcoholic_category(i.category)
              )
            end,
            'ingredients', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'ingredient_id', bri.ingredient_id,
                    'name', i.name,
                    'amount_value', bri.amount_value,
                    'amount_unit', bri.amount_unit,
                    'sort_order', bri.sort_order
                  )
                  order by bri.sort_order
                )
                from public.bar_recipe_ingredients bri
                join public.ingredients i on i.id = bri.ingredient_id
                where bri.bar_recipe_id = br.id
              ),
              '[]'::jsonb
            )
          )
          order by br.name
        )
        from public.bar_recipes br
        where br.bar_id = p_bar_id and br.deleted_at is null
      ),
      '[]'::jsonb
    ) as house_recipes,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object('ingredient_id', bis.ingredient_id, 'is_86d', bis.is_86d)
        )
        from public.bar_ingredient_stock bis
        where bis.bar_id = p_bar_id and bis.is_86d = true
      ),
      '[]'::jsonb
    ) as stock_86,
    -- One entry per currently 86'd ingredient, every rank included, every
    -- locale's translations shipped: stock filtering, locale choice, and the
    -- note hash check happen client side in pickSubstitutes (spec 0065).
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'ingredient_id', oi.id,
            'reviewed', oi.substitutes_reviewed_at is not null,
            'allergens', oi.allergens,
            'items', coalesce(
              (
                select jsonb_agg(
                  jsonb_build_object(
                    'substitute_ingredient_id', s.substitute_ingredient_id,
                    'name', si.name,
                    'name_translations', coalesce(
                      (
                        select jsonb_object_agg(it.locale, it.name)
                        from public.ingredient_translations it
                        where it.ingredient_id = si.id
                      ),
                      '{}'::jsonb
                    ),
                    'rank', s.rank,
                    'ratio', s.ratio,
                    'note', s.note,
                    'note_hash', s.note_hash,
                    'note_translations', coalesce(
                      (
                        select jsonb_object_agg(
                          st.locale,
                          jsonb_build_object('note', st.note, 'source_note_hash', st.source_note_hash)
                        )
                        from public.ingredient_substitute_translations st
                        where st.ingredient_id = s.ingredient_id
                          and st.substitute_ingredient_id = s.substitute_ingredient_id
                      ),
                      '{}'::jsonb
                    ),
                    'category', si.category,
                    'allergens', si.allergens
                  )
                  order by s.rank
                )
                from public.ingredient_substitutes s
                join public.ingredients si on si.id = s.substitute_ingredient_id
                where s.ingredient_id = oi.id
              ),
              '[]'::jsonb
            )
          )
        )
        from public.bar_ingredient_stock bis
        join public.ingredients oi on oi.id = bis.ingredient_id
        where bis.bar_id = p_bar_id and bis.is_86d = true
      ),
      '[]'::jsonb
    ) as substitutes;
end;
$$;

revoke all on function public.fetch_bar_service_data(uuid) from public;
revoke execute on function public.fetch_bar_service_data(uuid) from anon;
grant execute on function public.fetch_bar_service_data(uuid) to authenticated;

-- 5. Tracer row: the ingredient named exactly Champagne, by id. The other
-- Champagne row ("Champagne (or Dry Sparkling Wine)", null) is fixed by the
-- reviewed reclassification migration.
update public.ingredients
set category = 'wine_beer'
where id = 'a8d283b2-46d4-4aa4-bbcc-8b141256202b'
  and name = 'Champagne';

notify pgrst, 'reload schema';

commit;
