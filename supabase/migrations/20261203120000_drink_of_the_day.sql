-- Spec 0080 (drink of the day and seasonal picks), build plan task 1
-- (AC-1 to AC-4).
--
-- The daily pick is a pure function of the clamped date and the mode: no
-- table, no schedule. Two internal helpers do the work so the database checks
-- can call them with fixed dates; only the public drink_of_the_day is granted
-- to client roles, and it clamps the date first (AC-4), so nobody can pull
-- picks for far future dates.
--
-- drink_of_the_day is security definer because the helpers are not granted to
-- anon or authenticated. That is safe: it reads only public catalog tables,
-- takes no caller identity, and applies the same live filter recipes_select
-- does (deleted_at is null).
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261203120000_drink_of_the_day_down.sql.
-- Checks: supabase/tests/drink_of_the_day_check.sql.
-- Spec: docs/specs/0080-drink-day-seasonal-picks/index.md

begin;

-- AC-4: the client's local date is trusted only within one day of the
-- server's UTC date; anything else (or null) becomes the UTC date.
create function public.seasonal_clamp_date(local_date date)
returns date
language sql
stable
set search_path = ''
as $function$
  select case
    when seasonal_clamp_date.local_date is not null
     and abs(seasonal_clamp_date.local_date - (now() at time zone 'utc')::date) <= 1
      then seasonal_clamp_date.local_date
    else (now() at time zone 'utc')::date
  end;
$function$;

-- AC-2, AC-3: the daily pick, no clamp. The pool is shuffled by md5 of the id
-- and the cycle number, and the day walks through it one position at a time,
-- so no drink repeats within a cycle; each new cycle reshuffles. Returns null
-- when the pool is empty (n = 0 is never divided by).
create function public.seasonal_pick_for_date(on_date date, mocktails_only boolean)
returns uuid
language sql
stable
set search_path = ''
as $function$
  with pool as (
    select r.id
    from public.recipes r
    where r.deleted_at is null
      and r.image_url is not null
      and r.image_url <> ''
      and r.fame_score is not null
      -- Spec 0063 / AC-14: the mode narrows the pool before the count.
      and (not seasonal_pick_for_date.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  ),
  params as (
    select (seasonal_pick_for_date.on_date - date '2026-01-01')::bigint as day_number,
           (select count(*) from pool)::bigint as n
  ),
  lap as (
    select floor(p.day_number::numeric / p.n)::bigint as cycle_number,
           mod(mod(p.day_number, p.n) + p.n, p.n) as pos
    from params p
    where p.n > 0
  ),
  ordered as (
    select pool.id,
           row_number() over (
             order by md5(pool.id::text || ':' || c.cycle_number::text), pool.id
           ) - 1 as idx
    from pool
    cross join lap c
  )
  select o.id
  from ordered o
  join lap c on o.idx = c.pos;
$function$;

-- AC-1, AC-2: the homepage daily card. Zero or one row.
create function public.drink_of_the_day(
  local_date date default null,
  locale text default 'en'::text,
  mocktails_only boolean default false
)
returns table (id uuid, name text, image_url text, alcoholic_status text, base_name text)
language sql
stable
security definer
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(drink_of_the_day.locale) as locale
  ),
  pick as (
    select public.seasonal_pick_for_date(
      public.seasonal_clamp_date(drink_of_the_day.local_date),
      drink_of_the_day.mocktails_only
    ) as id
  )
  select r.id,
         coalesce(rt.name, r.name) as name,
         r.image_url,
         r.alcoholic_status,
         r.name as base_name
  from pick
  join public.recipes r on r.id = pick.id
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.deleted_at is null;
$function$;

alter function public.drink_of_the_day(date, text, boolean) owner to postgres;

-- Internal helpers: service role only (the checks run as postgres).
revoke execute on function public.seasonal_clamp_date(date) from public, anon, authenticated;
grant execute on function public.seasonal_clamp_date(date) to service_role;
revoke execute on function public.seasonal_pick_for_date(date, boolean) from public, anon, authenticated;
grant execute on function public.seasonal_pick_for_date(date, boolean) to service_role;

revoke execute on function public.drink_of_the_day(date, text, boolean) from public;
grant execute on function public.drink_of_the_day(date, text, boolean)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
