-- Spec 0080 (drink of the day and seasonal picks), build plan task 4
-- (AC-9, AC-10, AC-11, AC-13, AC-14, AC-18).
--
-- seasonal_collections_list (public) feeds the web /seasonal index, the
-- "In season now" badge, the off season note, page existence (404), and the
-- sitemap. It always counts the full catalog, since the server cannot know
-- the visitor's mode. seasonal_collection_recipes (public) pages one
-- collection's drinks by fame_score, filtered by the mode.
--
-- Three internal helpers, service role only, like the task 1 and 3 helpers:
-- seasonal_collection_members (live member ids of a collection in a mode),
-- seasonal_month_day (a month and day in a year, clamping Feb 29 to Feb 28 in
-- a non leap year), and seasonal_window_for_date (the current or next window
-- of a collection as concrete dates).
--
-- Both public functions are security definer for the same reason
-- active_seasonal_collection is: they call service role only helpers, read
-- only public catalog tables, take no caller identity, and apply the same
-- live filter recipes_select does (deleted_at is null).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261203150000_seasonal_collection_pages_down.sql.
-- Checks: supabase/tests/seasonal_collection_pages_check.sql.
-- Spec: docs/specs/0080-drink-day-seasonal-picks/index.md

begin;

-- AC-8, AC-14: a collection's live member drinks in a mode. A drink with two
-- of the collection's tags appears once.
create function public.seasonal_collection_members(collection_id uuid, mocktails_only boolean)
returns setof uuid
language sql
stable
set search_path = ''
as $function$
  select distinct r.id
  from public.seasonal_collection_tags ct
  join public.recipe_tags rt on rt.tag_id = ct.tag_id
  join public.recipes r on r.id = rt.recipe_id
  where ct.collection_id = seasonal_collection_members.collection_id
    and r.deleted_at is null
    and (not seasonal_collection_members.mocktails_only
         or r.id in (select ms.id from public.mocktail_safe_recipes ms));
$function$;

-- A month and day in a given year; a day past the month's end (Feb 29 in a
-- non leap year) becomes the month's last day.
create function public.seasonal_month_day(year int, month int, day int)
returns date
language sql
immutable
set search_path = ''
as $function$
  select make_date(
    seasonal_month_day.year,
    seasonal_month_day.month,
    least(
      seasonal_month_day.day,
      extract(day from (make_date(seasonal_month_day.year, seasonal_month_day.month, 1)
        + interval '1 month - 1 day'))::int
    )
  );
$function$;

-- The window shown for a collection on a date (spec: "Window display"): the
-- one containing the date if there is one, else the next one to start.
-- Recurring windows become concrete dates in the year before, of, and after
-- the date, so the Dec 26 to Jan 1 window seen on Jan 1 starts the previous
-- year, and a window that already ended this year comes back next year.
-- Zero rows when no window is left (only possible for dated windows).
create function public.seasonal_window_for_date(collection_id uuid, on_date date)
returns table (starts_on date, ends_on date)
language sql
stable
set search_path = ''
as $function$
  with concrete as (
    select w.starts_on, w.ends_on
    from public.seasonal_collection_windows w
    where w.collection_id = seasonal_window_for_date.collection_id
      and w.starts_on is not null
    union all
    select
      public.seasonal_month_day(y.base, w.start_month, w.start_day),
      public.seasonal_month_day(
        y.base + case
          when row(w.start_month::int, w.start_day::int) > row(w.end_month::int, w.end_day::int)
            then 1 else 0 end,
        w.end_month, w.end_day)
    from public.seasonal_collection_windows w
    cross join lateral (
      select extract(year from seasonal_window_for_date.on_date)::int + offs as base
      from generate_series(-1, 1) as offs
    ) y
    where w.collection_id = seasonal_window_for_date.collection_id
      and w.start_month is not null
  )
  select c.starts_on, c.ends_on
  from concrete c
  where c.ends_on >= seasonal_window_for_date.on_date
  order by (c.starts_on <= seasonal_window_for_date.on_date) desc,
           case when c.starts_on <= seasonal_window_for_date.on_date then c.ends_on end asc,
           c.starts_on asc
  limit 1;
$function$;

-- AC-9, AC-11, AC-13, AC-18: every enabled collection with at least 8 live
-- drinks in the full catalog. is_active marks the AC-6 winner on the date
-- (full catalog), so exactly one row at most says "In season now". The date
-- is clamped like the other public functions; omitted, it is the server's
-- UTC date.
create function public.seasonal_collections_list(
  locale text default 'en'::text,
  on_date date default null
)
returns table (
  slug text,
  kind text,
  name text,
  description text,
  drink_count int,
  is_active boolean,
  window_starts_on date,
  window_ends_on date
)
language sql
stable
security definer
set search_path = ''
as $function$
  with on_day as (
    select public.seasonal_clamp_date(seasonal_collections_list.on_date) as d
  ),
  resolved_locale as (
    select public.resolve_locale(seasonal_collections_list.locale) as locale
  ),
  winner as (
    select public.seasonal_winner_for_date(od.d, false) as id from on_day od
  ),
  counted as (
    select c.id, c.slug, c.kind, c.priority,
           (select count(*) from public.seasonal_collection_members(c.id, false))::int as n
    from public.seasonal_collections c
    where c.is_enabled
  )
  select c.slug,
         c.kind,
         coalesce(t.name, en.name) as name,
         coalesce(t.description, en.description) as description,
         c.n as drink_count,
         c.id is not distinct from (select w.id from winner w) as is_active,
         win.starts_on as window_starts_on,
         win.ends_on as window_ends_on
  from counted c
  cross join on_day od
  left join lateral public.seasonal_window_for_date(c.id, od.d) win on true
  left join public.seasonal_collection_translations t
    on t.collection_id = c.id and t.locale = (select locale from resolved_locale)
  left join public.seasonal_collection_translations en
    on en.collection_id = c.id and en.locale = 'en'
  where c.n >= 8
  -- The active collection first, then by the start of the shown window
  -- (current ones before upcoming ones), so the index reads like a calendar.
  order by c.id is not distinct from (select w.id from winner w) desc,
           win.starts_on asc nulls last, c.slug asc;
$function$;

-- AC-10, AC-12, AC-14: one page of a collection's drinks, ordered by
-- fame_score (highest first), then localized name, then id for stable paging.
-- An unknown, disabled, or thin (fewer than 8 drinks in the full catalog)
-- slug returns no rows. In mocktails only mode only safe drinks come back
-- and total_count counts only those, so a real collection with none returns
-- zero rows (the page shows the empty state; existence is decided by
-- seasonal_collections_list). No photo filter: cards handle a missing image.
create function public.seasonal_collection_recipes(
  collection_slug text,
  locale text default 'en'::text,
  mocktails_only boolean default false,
  page_limit int default 48,
  page_offset int default 0
)
returns table (
  collection_name text,
  collection_description text,
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text,
  total_count int
)
language sql
stable
security definer
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(seasonal_collection_recipes.locale) as locale
  ),
  collection as (
    select c.id
    from public.seasonal_collections c
    where c.slug = seasonal_collection_recipes.collection_slug
      and c.is_enabled
      and (select count(*) from public.seasonal_collection_members(c.id, false)) >= 8
  ),
  members as (
    select r.id, r.name, r.image_url, r.alcoholic_status, r.fame_score,
           coalesce(rt.name, r.name) as localized_name
    from collection col
    cross join lateral public.seasonal_collection_members(col.id,
      seasonal_collection_recipes.mocktails_only) as m(recipe_id)
    join public.recipes r on r.id = m.recipe_id
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  ),
  total as (
    select count(*)::int as n from members
  )
  select coalesce(t.name, en.name) as collection_name,
         coalesce(t.description, en.description) as collection_description,
         m.id,
         m.localized_name as name,
         m.image_url,
         m.alcoholic_status,
         m.name as base_name,
         (select n from total) as total_count
  from members m
  cross join collection col
  left join public.seasonal_collection_translations t
    on t.collection_id = col.id and t.locale = (select locale from resolved_locale)
  left join public.seasonal_collection_translations en
    on en.collection_id = col.id and en.locale = 'en'
  order by m.fame_score desc nulls last, m.localized_name asc, m.id asc
  limit least(greatest(coalesce(seasonal_collection_recipes.page_limit, 48), 1), 100)
  offset greatest(coalesce(seasonal_collection_recipes.page_offset, 0), 0);
$function$;

alter function public.seasonal_collections_list(text, date) owner to postgres;
alter function public.seasonal_collection_recipes(text, text, boolean, int, int) owner to postgres;

-- Internal helpers: service role only (the checks run as postgres).
revoke execute on function public.seasonal_collection_members(uuid, boolean) from public, anon, authenticated;
grant execute on function public.seasonal_collection_members(uuid, boolean) to service_role;
revoke execute on function public.seasonal_month_day(int, int, int) from public, anon, authenticated;
grant execute on function public.seasonal_month_day(int, int, int) to service_role;
revoke execute on function public.seasonal_window_for_date(uuid, date) from public, anon, authenticated;
grant execute on function public.seasonal_window_for_date(uuid, date) to service_role;

revoke execute on function public.seasonal_collections_list(text, date) from public;
grant execute on function public.seasonal_collections_list(text, date)
  to anon, authenticated, service_role;
revoke execute on function public.seasonal_collection_recipes(text, text, boolean, int, int) from public;
grant execute on function public.seasonal_collection_recipes(text, text, boolean, int, int)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
