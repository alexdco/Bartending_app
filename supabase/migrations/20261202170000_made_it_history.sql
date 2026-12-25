-- Spec 0079 (personal recipe notes and made it log), build plan task 3
-- (AC-7 to AC-9).
--
-- History reads for the Saved row and the Made it screen. Both are security
-- invoker: they only see the caller's own entries, and joining recipes lets
-- recipes_select hide soft deleted or invisible drinks (AC-9). The mocktail
-- filter matches fetch_collections (spec 0063, AC-8). History order is
-- made_on desc, created_at desc, id desc everywhere.
--
-- Applied by hand in the dashboard SQL editor after
-- 20261202160000_recipe_notes_made_it_log.sql. Rollback:
-- supabase/rollbacks/20261202170000_made_it_history_down.sql.
-- Spec: docs/specs/0079-recipe-notes-made-it-log/index.md

begin;

-- AC-7: totals for the history top line and the pinned Saved row.
create function public.fetch_made_it_summary(p_mocktails_only boolean default false)
returns table (
  make_count integer,
  drink_count integer,
  cover_image_url text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with visible as (
    select e.id, e.recipe_id, e.made_on, e.created_at, r.image_url
    from public.made_it_entries e
    join public.recipes r on r.id = e.recipe_id
    where e.user_id = (select auth.uid())
      and (not p_mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  )
  select
    (select count(*)::integer from visible) as make_count,
    (select count(distinct v.recipe_id)::integer from visible v) as drink_count,
    (
      select v.image_url from visible v
      order by v.made_on desc, v.created_at desc, v.id desc
      limit 1
    ) as cover_image_url;
$function$;

revoke execute on function public.fetch_made_it_summary(boolean) from public;
grant execute on function public.fetch_made_it_summary(boolean) to anon, authenticated;

-- AC-7: one page of entries, newest first, with the recipe fields
-- fetch_collection_recipes returns. Same page clamp.
create function public.fetch_made_it_entries(
  p_locale text default 'en'::text,
  p_page_limit integer default 20,
  p_page_offset integer default 0,
  p_mocktails_only boolean default false
)
returns table (
  id uuid,
  recipe_id uuid,
  made_on date,
  comment text,
  created_at timestamptz,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    e.id,
    e.recipe_id,
    e.made_on,
    e.comment,
    e.created_at,
    coalesce(rt.name, r.name) as name,
    r.image_url,
    r.alcoholic_status,
    r.name as base_name
  from public.made_it_entries e
  join public.recipes r on r.id = e.recipe_id
  left join public.recipe_translations rt
    on rt.recipe_id = r.id
    and rt.locale = (select locale from resolved_locale)
  where e.user_id = (select auth.uid())
    -- Spec 0063: filtered before limit and offset.
    and (not p_mocktails_only
         or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  order by e.made_on desc, e.created_at desc, e.id desc
  limit least(greatest(p_page_limit, 1), 50)
  offset greatest(p_page_offset, 0);
$function$;

revoke execute on function public.fetch_made_it_entries(text, integer, integer, boolean) from public;
grant execute on function public.fetch_made_it_entries(text, integer, integer, boolean)
  to anon, authenticated;

notify pgrst, 'reload schema';

commit;
