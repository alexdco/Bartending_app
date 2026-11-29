-- Rollback for 20261128120000_alcoholic_category.sql (spec 0066).
-- Run the reclassification rollback (20261128…_wine_beer_reclassify_down.sql)
-- first if it was applied: narrowing the constraint fails while any row is
-- wine_beer, and then this whole transaction rolls back unchanged.
-- Order: views and function back to their old bodies, then drop the helper
-- (the views depend on it), then the tracer row, then the constraint.

begin;

-- Views as in 20261119140000 (create or replace, since they exist).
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
        and i.category in ('spirit', 'liqueur')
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
    and coalesce(i.category, '') not in ('spirit', 'liqueur');

revoke all on public.mocktail_safe_recipes, public.mocktail_visible_ingredients
  from public, anon, authenticated;
grant select on public.mocktail_safe_recipes, public.mocktail_visible_ingredients
  to anon, authenticated, service_role;

-- fetch_bar_service_data as in 20261123130000.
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
            -- AC-6: a based house recipe follows its base recipe's status
            -- (only 'non_alcoholic' counts); a standalone one is alcohol
            -- free when none of its ingredients is a spirit or liqueur.
            'alcohol_free', case
              when br.base_recipe_id is not null then coalesce(
                (
                  select r.alcoholic_status = 'non_alcoholic'
                  from public.recipes r
                  where r.id = br.base_recipe_id
                ),
                false
              )
              else not exists (
                select 1
                from public.bar_recipe_ingredients bri
                join public.ingredients i on i.id = bri.ingredient_id
                where bri.bar_recipe_id = br.id
                  and i.category in ('spirit', 'liqueur')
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

drop function public.is_alcoholic_category(text);

update public.ingredients
set category = 'spirit'
where id = 'a8d283b2-46d4-4aa4-bbcc-8b141256202b'
  and category = 'wine_beer';

alter table public.ingredients drop constraint ingredients_category_check;
alter table public.ingredients add constraint ingredients_category_check
  check (category is null or category in ('spirit', 'liqueur', 'citrus', 'other'));

comment on column public.ingredients.category is
  'Haiku classified ingredient category, one of spirit/liqueur/citrus/other. Null until classified by the import job or the one time backfill script (AC-9).';

notify pgrst, 'reload schema';

commit;
