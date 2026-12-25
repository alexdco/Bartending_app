-- Hand run database checks for spec 0080 (drink of the day and seasonal
-- picks), build plan task 1 (AC-2 to AC-4, AC-15 empty pool).
-- Paste into the Supabase SQL editor after applying
-- 20261203120000_drink_of_the_day.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the temporary soft deletes below are rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>. Every statement passed to
-- run_as returns a row, because run_as reads it with execute ... into.
-- Fixed dates call the unclamped seasonal_pick_for_date; the clamp is tested
-- through drink_of_the_day with dates relative to today.
-- Spec: docs/specs/0080-drink-day-seasonal-picks/index.md

begin;

create function pg_temp.run_as(p_role text, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', '', true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v_out;
  exception when others then
    execute 'reset role';
    return 'ERR:' || sqlstate || ':' || sqlerrm;
  end;
  execute 'reset role';
  return coalesce(v_out, 'ok');
end;
$$;

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

do $check$
declare
  v_report text := '';
  v_today date := (now() at time zone 'utc')::date;
  v_n int;
  v_mn int;
  v_a uuid;
  v_b uuid;
  v_c uuid;
  v_res text;
begin
  select count(*) into v_n from public.recipes r
  where r.deleted_at is null and r.image_url is not null and r.image_url <> ''
    and r.fame_score is not null;
  select count(*) into v_mn from public.recipes r
  where r.deleted_at is null and r.image_url is not null and r.image_url <> ''
    and r.fame_score is not null
    and r.id in (select ms.id from public.mocktail_safe_recipes ms);

  -- AC-2: same date, same drink; next date, a different one.
  v_a := public.seasonal_pick_for_date('2026-12-03', false);
  v_b := public.seasonal_pick_for_date('2026-12-03', false);
  v_c := public.seasonal_pick_for_date('2026-12-04', false);
  v_report := v_report || pg_temp.line(v_a is not null and v_a = v_b, 'AC-2 same date repeats the pick', coalesce(v_a::text, 'null'));
  v_report := v_report || pg_temp.line(v_a <> v_c, 'AC-2 next date changes the pick', coalesce(v_c::text, 'null'));

  -- AC-2: the pick is in the pool (live, photo, fame score).
  v_report := v_report || pg_temp.line(
    (select count(*) from public.recipes r
      where r.id = v_a and r.deleted_at is null and r.image_url <> '' and r.fame_score is not null) = 1,
    'AC-2 pick is live with a photo and fame score', 'pool');

  -- AC-3: n consecutive dates give n distinct drinks, in both modes, and
  -- dates before 2026 still pick (no negative position).
  v_report := v_report || pg_temp.line(
    (select count(distinct public.seasonal_pick_for_date(date '2026-01-01' + g, false))
       from generate_series(0, v_n - 1) g) = v_n,
    'AC-3 no repeats in a full cycle', format('n=%s', v_n));
  v_report := v_report || pg_temp.line(
    (select count(distinct public.seasonal_pick_for_date(date '2026-01-01' + g, true))
       from generate_series(0, v_mn - 1) g) = v_mn,
    'AC-3 no repeats in a full mocktail cycle', format('n=%s', v_mn));
  v_report := v_report || pg_temp.line(
    public.seasonal_pick_for_date('2025-06-01', false) is not null,
    'AC-3 a date before 2026 still picks', 'negative day number');

  -- AC-14: the mocktail pick is mocktail safe.
  v_report := v_report || pg_temp.line(
    public.seasonal_pick_for_date('2026-12-03', true) in (select ms.id from public.mocktail_safe_recipes ms),
    'AC-14 mocktail pick is mocktail safe', 'mode');

  -- AC-4: within one day is trusted; five days ahead or a null is the UTC date.
  v_report := v_report || pg_temp.line(
    (select id from public.drink_of_the_day(v_today + 5)) = (select id from public.drink_of_the_day()),
    'AC-4 five days ahead is clamped to today', 'clamp');
  v_report := v_report || pg_temp.line(
    (select id from public.drink_of_the_day(v_today - 30)) = public.seasonal_pick_for_date(v_today, false),
    'AC-4 a month back is clamped to today', 'clamp');
  v_report := v_report || pg_temp.line(
    (select id from public.drink_of_the_day(v_today + 1)) = public.seasonal_pick_for_date(v_today + 1, false)
      and (select id from public.drink_of_the_day(v_today - 1)) = public.seasonal_pick_for_date(v_today - 1, false),
    'AC-4 one day either side is trusted', 'clamp');

  -- Invariant: locale changes the name shown, never the drink.
  v_report := v_report || pg_temp.line(
    (select id from public.drink_of_the_day(v_today, 'fr')) = (select id from public.drink_of_the_day(v_today, 'en')),
    'Invariant locale does not change the pick', 'fr vs en');

  -- Grants: the public function works for anon; the helpers do not.
  v_res := pg_temp.run_as('anon', 'select id::text from public.drink_of_the_day()');
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'Grant anon can call drink_of_the_day', v_res);
  v_res := pg_temp.run_as('anon', format('select public.seasonal_pick_for_date(%L, false)::text', '2030-01-01'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'Grant anon cannot call the unclamped pick', v_res);
  v_res := pg_temp.run_as('authenticated', format('select public.seasonal_clamp_date(%L)::text', '2030-01-01'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'Grant authenticated cannot call the clamp helper', v_res);

  -- Invariant: a soft deleted drink is never the pick.
  v_a := public.seasonal_pick_for_date(v_today, false);
  update public.recipes set deleted_at = now() where id = v_a;
  v_report := v_report || pg_temp.line(
    coalesce((select id from public.drink_of_the_day(v_today)), gen_random_uuid()) <> v_a,
    'Invariant soft deleted drink is not picked', v_a::text);

  -- AC-15: an empty pool returns no row, never an error.
  update public.recipes set deleted_at = now()
  where deleted_at is null and id in (select ms.id from public.mocktail_safe_recipes ms);
  v_report := v_report || pg_temp.line(
    public.seasonal_pick_for_date(v_today, true) is null
      and (select count(*) from public.drink_of_the_day(v_today, 'en', true)) = 0,
    'AC-15 empty pool returns no row', 'mocktail pool emptied');

  raise exception 'drink_of_the_day_check report:%', v_report;
end;
$check$;

rollback;
