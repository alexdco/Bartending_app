-- Rollback for 20261204170000_homemade_syrup_tracker.sql (spec 0082 task 1).
--
-- Restores fetch_pantry_items exactly as 20261119150000_mocktails_only_lists.sql
-- left it, then drops the batches table (stored batches are lost) and the
-- syrup_kind column. Deploy web and mobile builds that predate the tracker
-- first: they read only ingredient_id and name, so they work either way.

begin;

drop function public.admin_set_ingredient_syrup_kind(uuid, text);

drop function public.fetch_pantry_items(text, boolean);

create function public.fetch_pantry_items(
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
    pi.ingredient_id,
    coalesce(it.name, i.name) as name
  from public.pantry_items pi
  join public.ingredients i on i.id = pi.ingredient_id
  left join public.ingredient_translations it
    on it.ingredient_id = i.id
    and it.locale = (select locale from resolved_locale)
  where pi.user_id = auth.uid()
    -- Spec 0063 AC-7.
    and (not p_mocktails_only
         or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v));
$function$;

revoke execute on function public.fetch_pantry_items(text, boolean) from public;
grant execute on function public.fetch_pantry_items(text, boolean)
  to anon, authenticated, service_role;

drop table public.homemade_batches;
drop function public.homemade_batches_validate();

alter table public.ingredients drop column syrup_kind;

commit;
