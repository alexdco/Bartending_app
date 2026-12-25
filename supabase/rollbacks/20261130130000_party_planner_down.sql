-- Rollback for 20261130130000_party_planner.sql (spec 0072, task 1).
-- Restores fetch_shopping_list_items to its 20261119150000 shape, removes
-- send_party_list, the shopping list quantity columns, the UPDATE policy and
-- the plan ownership check, then drops both party tables and their trigger
-- functions. Every sent quantity and every plan is lost. Paste into the
-- dashboard SQL editor.

begin;

drop function if exists public.fetch_shopping_list_items(text, boolean);

create function public.fetch_shopping_list_items(
  p_locale text default 'en'::text,
  p_mocktails_only boolean default false
)
returns table (ingredient_id uuid, name text)
language sql
stable
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    sli.ingredient_id,
    coalesce(it.name, i.name) as name
  from public.shopping_list_items sli
  join public.ingredients i on i.id = sli.ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id
    and it.locale = (select locale from resolved_locale)
  where sli.user_id = (select auth.uid())
    -- Spec 0063 AC-7.
    and (not p_mocktails_only
         or sli.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
  order by sli.created_at, sli.ingredient_id;
$function$;

revoke execute on function public.fetch_shopping_list_items(text, boolean) from public;
grant execute on function public.fetch_shopping_list_items(text, boolean)
  to anon, authenticated, service_role;

drop function if exists public.send_party_list(uuid, jsonb);

drop policy if exists shopping_list_items_update on public.shopping_list_items;
drop policy if exists shopping_list_items_insert on public.shopping_list_items;

create policy shopping_list_items_insert on public.shopping_list_items
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop index if exists public.shopping_list_items_party_plan_id_idx;

alter table public.shopping_list_items
  drop column if exists party_plan_id,
  drop column if exists count_unit,
  drop column if exists count,
  drop column if exists bottle_ml,
  drop column if exists amount_unit,
  drop column if exists amount_ml;

drop table if exists public.party_plan_drinks;
drop table if exists public.party_plans;

drop function if exists public.party_plan_drinks_touch_plan();
drop function if exists public.party_plan_drinks_enforce_limit();
drop function if exists public.party_plans_enforce_limit();

notify pgrst, 'reload schema';

commit;
