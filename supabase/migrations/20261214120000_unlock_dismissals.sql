-- Spec 0093: let users hide ingredients from the unlock ranking.
--
-- 1. unlock_dismissals: one row per user and hidden ingredient, owner only.
-- 2. unlock_recipe_pairs: the ranking's counting rules as a helper (a copy
--    for now; the spec's Follow-up folds rank_unlock_ingredients onto it).
--    Any change to the counting rules changes BOTH in the same migration.
-- 3. rank_unlock_ingredients: the 0070 body plus one `not exists` before the
--    limit (AC-5). Same signature and return shape.
-- 4. list_unlock_dismissals: the hidden list (AC-8).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261214120000_unlock_dismissals_down.sql.
-- Checks: supabase/tests/unlock_dismissals_check.sql.

-- 1. The table (AC-6, AC-15). The primary key starts with user_id, which
-- serves both the ranking's lookup and the hidden list read.
create table public.unlock_dismissals (
  user_id uuid not null references auth.users (id) on delete cascade,
  ingredient_id uuid not null references public.ingredients (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, ingredient_id)
);

alter table public.unlock_dismissals enable row level security;

create policy unlock_dismissals_select on public.unlock_dismissals
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy unlock_dismissals_insert on public.unlock_dismissals
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy unlock_dismissals_delete on public.unlock_dismissals
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- No update policy: writes are insert (ignoreDuplicates) and delete only.
revoke all on public.unlock_dismissals from public, anon, authenticated;
grant select, insert, delete on public.unlock_dismissals to authenticated;
grant all on public.unlock_dismissals to service_role;

-- 2. One row per live recipe whose only missing non staple ingredient is
-- ingredient_id, for the caller's pantry. Owns the recipe filters only;
-- callers own the ingredient filters (not is_staple, mocktail visible).
-- Copied from rank_unlock_ingredients (20261130120000): keep them in step.
create function public.unlock_recipe_pairs(p_mocktails_only boolean)
returns table (
  ingredient_id uuid,
  recipe_id uuid
)
language sql
stable
security invoker
set search_path = ''
as $function$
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
      (array_agg(i.id) filter (where pi.ingredient_id is null and not i.is_staple))[1]
        as missing_ingredient_id
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.pantry_items pi
      on pi.ingredient_id = ri.ingredient_id
      and pi.user_id = auth.uid()
      and (not p_mocktails_only
           or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
    group by ri.recipe_id
  )
  select
    rm.missing_ingredient_id as ingredient_id,
    r.id as recipe_id
  from public.recipes r
  join recipe_totals rt2 on rt2.recipe_id = r.id
  join recipe_missing rm on rm.recipe_id = r.id
  where r.deleted_at is null
    and rt2.non_staple_count > 0
    and rm.missing_count = 1
    and (not p_mocktails_only
         or r.id in (select ms.id from public.mocktail_safe_recipes ms));
$function$;

revoke execute on function public.unlock_recipe_pairs(boolean) from public;
grant execute on function public.unlock_recipe_pairs(boolean)
  to anon, authenticated, service_role;

-- 3. The 0070 body, unchanged apart from the dismissal filter in the final
-- where, before order by and limit (AC-5).
create or replace function public.rank_unlock_ingredients(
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
    -- Spec 0093 AC-5: the caller's dismissals leave before the limit.
    and not exists (
      select 1
      from public.unlock_dismissals d
      where d.user_id = auth.uid() and d.ingredient_id = i.id
    )
  order by pi2.unlock_count desc, coalesce(it.name, i.name) asc, i.id asc
  limit least(greatest(result_limit, 1), 20);
end;
$function$;

revoke execute on function public.rank_unlock_ingredients(integer, text, boolean) from public;
grant execute on function public.rank_unlock_ingredients(integer, text, boolean)
  to anon, authenticated, service_role;

-- 4. The hidden list (AC-8): every dismissal except staples, mocktail
-- visible only in the mode, with today's count when it would rank.
create function public.list_unlock_dismissals(
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (
  ingredient_id uuid,
  name text,
  unlock_count integer,
  dismissed_at timestamptz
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
  with counts as (
    select p.ingredient_id, count(distinct p.recipe_id)::integer as unlock_count
    from public.unlock_recipe_pairs(list_unlock_dismissals.mocktails_only) p
    group by p.ingredient_id
  )
  select
    i.id as ingredient_id,
    coalesce(it.name, i.name) as name,
    c.unlock_count,
    d.created_at as dismissed_at
  from public.unlock_dismissals d
  join public.ingredients i on i.id = d.ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id and it.locale = resolved_locale
  left join counts c on c.ingredient_id = i.id
  where d.user_id = auth.uid()
    and not i.is_staple
    and (not list_unlock_dismissals.mocktails_only
         or i.id in (select v.id from public.mocktail_visible_ingredients v))
  order by d.created_at desc, coalesce(it.name, i.name) asc, i.id asc;
end;
$function$;

revoke execute on function public.list_unlock_dismissals(text, boolean) from public;
grant execute on function public.list_unlock_dismissals(text, boolean)
  to anon, authenticated, service_role;
