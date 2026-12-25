-- Spec 0070: rank missing ingredients by how many recipes each would finish.
-- Read only; no schema change. The recipe_totals and recipe_missing CTEs are
-- copied from match_recipes_to_pantry (20261119150000_mocktails_only_lists.sql)
-- so the two functions agree on what "one ingredient away" means. Change both
-- together.

create function public.rank_unlock_ingredients(
  result_limit integer default 20,
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (
  ingredient_id uuid,
  name text,
  unlock_count integer,
  on_shopping_list boolean,
  preview_recipes jsonb
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
declare
  resolved_locale text;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  return query
  with recipe_totals as (
    select
      ri.recipe_id,
      count(*) as total_count,
      count(*) filter (where not i.is_staple) as non_staple_count
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    group by ri.recipe_id
  ),
  recipe_missing as (
    select
      ri.recipe_id,
      count(*) filter (where pi.ingredient_id is null and not i.is_staple) as missing_count,
      -- With missing_count = 1 (filtered below) this holds exactly one id.
      (array_agg(i.id) filter (where pi.ingredient_id is null and not i.is_staple))[1]
        as missing_ingredient_id
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.pantry_items pi
      on pi.ingredient_id = ri.ingredient_id
      and pi.user_id = auth.uid()
      -- Spec 0063 AC-7: in the mode, pantry rows outside the visible
      -- ingredients are ignored by matching.
      and (not rank_unlock_ingredients.mocktails_only
           or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
    group by ri.recipe_id
  ),
  unlocked as (
    select
      rm.missing_ingredient_id,
      r.id as recipe_id,
      coalesce(rt.name, r.name) as recipe_name,
      r.name as recipe_base_name,
      r.fame_score
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join recipe_missing rm on rm.recipe_id = r.id
    where r.deleted_at is null
      and rt2.non_staple_count > 0
      and rm.missing_count = 1
      and (not rank_unlock_ingredients.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  ),
  ranked_preview as (
    select
      u.*,
      row_number() over (
        partition by u.missing_ingredient_id
        order by u.fame_score desc nulls last, u.recipe_name asc, u.recipe_id asc
      ) as preview_rank
    from unlocked u
  ),
  per_ingredient as (
    select
      rp.missing_ingredient_id,
      count(distinct rp.recipe_id)::integer as unlock_count,
      coalesce(
        jsonb_agg(
          jsonb_build_object('id', rp.recipe_id, 'name', rp.recipe_name, 'base_name', rp.recipe_base_name)
          order by rp.preview_rank
        ) filter (where rp.preview_rank <= 3),
        '[]'::jsonb
      ) as preview_recipes
    from ranked_preview rp
    group by rp.missing_ingredient_id
  )
  select
    i.id as ingredient_id,
    coalesce(it.name, i.name) as name,
    pi2.unlock_count,
    exists (
      select 1
      from public.shopping_list_items sl
      where sl.user_id = auth.uid() and sl.ingredient_id = i.id
    ) as on_shopping_list,
    pi2.preview_recipes
  from per_ingredient pi2
  join public.ingredients i on i.id = pi2.missing_ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id and it.locale = resolved_locale
  where not i.is_staple
    and (not rank_unlock_ingredients.mocktails_only
         or i.id in (select v.id from public.mocktail_visible_ingredients v))
  order by pi2.unlock_count desc, coalesce(it.name, i.name) asc, i.id asc
  limit least(greatest(result_limit, 1), 20);
end;
$function$;

revoke execute on function public.rank_unlock_ingredients(integer, text, boolean) from public;
grant execute on function public.rank_unlock_ingredients(integer, text, boolean)
  to anon, authenticated, service_role;
