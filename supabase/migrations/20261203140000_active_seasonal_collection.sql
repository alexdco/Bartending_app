-- Spec 0080 (drink of the day and seasonal picks), build plan task 3
-- (AC-5, AC-6, AC-7, AC-8, AC-14).
--
-- seasonal_winner_for_date (internal, no clamp) picks the one collection that
-- is active on a date in a mode. active_seasonal_collection (public) clamps
-- the client's date with the same helper drink_of_the_day uses, then returns
-- up to page_limit of the winner's drinks, shuffled by that date, with
-- today's drink of the day left out.
--
-- active_seasonal_collection is security definer because the helpers are not
-- granted to anon or authenticated. That is safe: it reads only public
-- catalog tables, takes no caller identity, and applies the same live filter
-- recipes_select does (deleted_at is null).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261203140000_active_seasonal_collection_down.sql.
-- Checks: supabase/tests/active_seasonal_collection_check.sql.
-- Spec: docs/specs/0080-drink-day-seasonal-picks/index.md

begin;

-- AC-6, AC-7, AC-8, AC-14: the winning collection on a date, no clamp.
-- Candidates are enabled, have a window containing the date, and have at
-- least 8 live member drinks in the mode (a drink with two of the tags counts
-- once). A holiday beats a season, then higher priority, then slug.
--
-- Window match (AC-7), both ends inclusive: a dated window by its two dates;
-- a recurring window by comparing (month, day) tuples, so an end of Feb 29
-- still covers Feb 28 in a non leap year. Start after end means the window
-- wraps the year end, so the date matches on or after the start or on or
-- before the end. Seasons use the northern hemisphere calendar for everyone.
--
-- The 8 drink minimum is a constant here, not a column (spec invariant).
create function public.seasonal_winner_for_date(on_date date, mocktails_only boolean)
returns uuid
language sql
stable
set search_path = ''
as $function$
  with today as (
    select extract(month from seasonal_winner_for_date.on_date)::int as m,
           extract(day from seasonal_winner_for_date.on_date)::int as d
  ),
  in_window as (
    select distinct w.collection_id
    from public.seasonal_collection_windows w
    cross join today t
    where (
      w.starts_on is not null
      and seasonal_winner_for_date.on_date between w.starts_on and w.ends_on
    )
    or (
      w.start_month is not null
      and case
        when row(w.start_month::int, w.start_day::int) <= row(w.end_month::int, w.end_day::int)
          then row(t.m, t.d) >= row(w.start_month::int, w.start_day::int)
           and row(t.m, t.d) <= row(w.end_month::int, w.end_day::int)
        else row(t.m, t.d) >= row(w.start_month::int, w.start_day::int)
          or row(t.m, t.d) <= row(w.end_month::int, w.end_day::int)
      end
    )
  ),
  member_counts as (
    select ct.collection_id, count(distinct r.id) as n
    from in_window iw
    join public.seasonal_collection_tags ct on ct.collection_id = iw.collection_id
    join public.recipe_tags rt on rt.tag_id = ct.tag_id
    join public.recipes r on r.id = rt.recipe_id
    where r.deleted_at is null
      -- Spec 0063 / AC-14: the mode narrows membership before the count.
      and (not seasonal_winner_for_date.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
    group by ct.collection_id
  )
  select c.id
  from public.seasonal_collections c
  join member_counts mc on mc.collection_id = c.id
  where c.is_enabled
    and mc.n >= 8
  order by (c.kind = 'holiday') desc, c.priority desc, c.slug asc
  limit 1;
$function$;

-- AC-5, AC-6, AC-14: the homepage seasonal row. Zero rows when no collection
-- qualifies. The date is clamped once and shared by the winner, the daily
-- pick to exclude, and the shuffle, so the row never contains today's drink.
-- The 8 drink minimum is counted before that exclusion, so a qualifying row
-- can show 7 drinks.
create function public.active_seasonal_collection(
  local_date date default null,
  locale text default 'en'::text,
  mocktails_only boolean default false,
  page_limit int default 10
)
returns table (
  collection_slug text,
  collection_kind text,
  collection_name text,
  collection_description text,
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with on_day as (
    select public.seasonal_clamp_date(active_seasonal_collection.local_date) as on_date
  ),
  resolved_locale as (
    select public.resolve_locale(active_seasonal_collection.locale) as locale
  ),
  winner as (
    select public.seasonal_winner_for_date(d.on_date, active_seasonal_collection.mocktails_only) as id
    from on_day d
  ),
  daily as (
    select public.seasonal_pick_for_date(d.on_date, active_seasonal_collection.mocktails_only) as id
    from on_day d
  ),
  members as (
    select distinct r.id, r.name, r.image_url, r.alcoholic_status
    from winner w
    join public.seasonal_collection_tags ct on ct.collection_id = w.id
    join public.recipe_tags rt on rt.tag_id = ct.tag_id
    join public.recipes r on r.id = rt.recipe_id
    where r.deleted_at is null
      and (not active_seasonal_collection.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
      and r.id is distinct from (select daily.id from daily)
  )
  select c.slug as collection_slug,
         c.kind as collection_kind,
         coalesce(ct.name, en.name) as collection_name,
         coalesce(ct.description, en.description) as collection_description,
         m.id,
         coalesce(rt.name, m.name) as name,
         m.image_url,
         m.alcoholic_status,
         m.name as base_name
  from members m
  cross join winner w
  cross join on_day d
  join public.seasonal_collections c on c.id = w.id
  left join public.seasonal_collection_translations ct
    on ct.collection_id = c.id and ct.locale = (select locale from resolved_locale)
  left join public.seasonal_collection_translations en
    on en.collection_id = c.id and en.locale = 'en'
  left join public.recipe_translations rt
    on rt.recipe_id = m.id and rt.locale = (select locale from resolved_locale)
  order by md5(m.id::text || ':' || d.on_date::text), m.id
  limit least(greatest(coalesce(active_seasonal_collection.page_limit, 10), 1), 20);
$function$;

alter function public.active_seasonal_collection(date, text, boolean, int) owner to postgres;

-- Internal helper: service role only (the checks run as postgres).
revoke execute on function public.seasonal_winner_for_date(date, boolean) from public, anon, authenticated;
grant execute on function public.seasonal_winner_for_date(date, boolean) to service_role;

revoke execute on function public.active_seasonal_collection(date, text, boolean, int) from public;
grant execute on function public.active_seasonal_collection(date, text, boolean, int)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
