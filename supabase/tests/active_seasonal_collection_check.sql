-- Hand run database checks for spec 0080 (drink of the day and seasonal
-- picks), build plan task 3 (AC-5 row shape and exclusion, AC-6 selection,
-- AC-7 window matching, AC-8 membership, AC-14 mode).
-- Paste into the Supabase SQL editor after applying
-- 20261203140000_active_seasonal_collection.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the test tag links, the disabled collection, and the soft
-- delete below are rolled back. The exception message IS the report: a
-- PASS/FAIL line per check. Errors come back as ERR:<sqlstate>:<message>.
-- Fixed date cases call the unclamped helper seasonal_winner_for_date; the
-- public function is tested with today's UTC date (it clamps anything else).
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

create function pg_temp.winner(p_date date, p_mocktails boolean default false)
returns text
language sql
as $$
  select coalesce(
    (select c.slug from public.seasonal_collections c
     where c.id = public.seasonal_winner_for_date(p_date, p_mocktails)),
    'none');
$$;

do $check$
declare
  v_report text := '';
  v_today date := (now() at time zone 'utc')::date;
  v_res text;
  v_n int;
  v_daily uuid;
  v_winner uuid;
  v_paddy uuid := (select id from public.seasonal_collections where slug = 'st-patricks-day');
  v_xmas uuid := (select id from public.seasonal_collections where slug = 'christmas');
  v_drink uuid;
begin
  -- AC-6, AC-7: selection on the dates the spec names (full catalog).
  v_res := pg_temp.winner('2026-12-03');
  v_report := v_report || pg_temp.line(v_res = 'christmas', 'AC-6 Dec 3 a holiday beats the season', v_res);
  v_res := pg_temp.winner('2026-12-28');
  v_report := v_report || pg_temp.line(v_res = 'new-years-eve', 'AC-6 Dec 28 New Year''s Eve beats Winter', v_res);
  v_res := pg_temp.winner('2027-01-01');
  v_report := v_report || pg_temp.line(v_res = 'new-years-eve', 'AC-7 Jan 1 the year end wrap window still matches', v_res);
  v_res := pg_temp.winner('2027-01-02');
  v_report := v_report || pg_temp.line(v_res = 'winter', 'AC-7 Jan 2 the wrap window has ended (inclusive end)', v_res);
  v_res := pg_temp.winner('2027-02-28');
  v_report := v_report || pg_temp.line(v_res = 'winter', 'AC-7 Feb 28 in a non leap year Winter''s Feb 29 end matches', v_res);
  v_res := pg_temp.winner('2027-03-01');
  v_report := v_report || pg_temp.line(v_res = 'spring', 'AC-7 Mar 1 Spring starts (inclusive start)', v_res);
  v_res := pg_temp.winner('2027-03-15');
  v_report := v_report || pg_temp.line(v_res = 'easter', 'AC-6 Mar 15 with St. Patrick''s under 8 drinks, Easter wins', v_res);

  -- AC-6: give St. Patrick's 8 or more drinks; priority 20 beats Easter's 10.
  insert into public.seasonal_collection_tags (collection_id, tag_id)
  select v_paddy, ct.tag_id
  from public.seasonal_collection_tags ct
  where ct.collection_id = v_xmas
  on conflict do nothing;
  v_res := pg_temp.winner('2027-03-15');
  v_report := v_report || pg_temp.line(v_res = 'st-patricks-day', 'AC-6 Mar 15 with St. Patrick''s at 8 or more, priority wins', v_res);

  -- AC-18 (database half): a disabled collection never wins.
  update public.seasonal_collections set is_enabled = false where slug = 'christmas';
  v_res := pg_temp.winner('2026-12-03');
  v_report := v_report || pg_temp.line(v_res = 'winter', 'AC-18 Dec 3 with Christmas switched off, Winter wins', v_res);
  update public.seasonal_collections set is_enabled = true where slug = 'christmas';

  -- AC-14: the minimum counts only mocktail safe drinks in the mode.
  select count(distinct r.id) into v_n
  from public.seasonal_collection_tags ct
  join public.recipe_tags rt on rt.tag_id = ct.tag_id
  join public.recipes r on r.id = rt.recipe_id and r.deleted_at is null
  where ct.collection_id = v_xmas
    and r.id in (select ms.id from public.mocktail_safe_recipes ms);
  v_res := pg_temp.winner('2026-12-03', true);
  v_report := v_report || pg_temp.line(
    (v_n >= 8) = (v_res = 'christmas'),
    'AC-14 Christmas wins in the mode only with 8 or more safe drinks',
    format('safe=%s winner=%s', v_n, v_res));

  -- AC-5: the public row on today's date. Up to 10 rows, one collection,
  -- the winner's, with today's drink of the day left out.
  v_winner := public.seasonal_winner_for_date(v_today, false);
  v_daily := public.seasonal_pick_for_date(v_today, false);
  select count(*) into v_n from public.active_seasonal_collection(v_today);
  v_report := v_report || pg_temp.line(
    case when v_winner is null then v_n = 0 else v_n between 7 and 10 end,
    'AC-5 row has 7 to 10 drinks, or none with no winner', format('n=%s', v_n));
  v_report := v_report || pg_temp.line(
    (select count(distinct collection_slug) from public.active_seasonal_collection(v_today)) <= 1
      and coalesce((select max(collection_slug) from public.active_seasonal_collection(v_today)), 'none')
        = coalesce((select slug from public.seasonal_collections where id = v_winner), 'none'),
    'AC-5 every row belongs to the winning collection', coalesce(v_winner::text, 'none'));
  v_report := v_report || pg_temp.line(
    not exists (select 1 from public.active_seasonal_collection(v_today, 'en', false, 20) a where a.id = v_daily),
    'Invariant the row never contains today''s drink of the day', coalesce(v_daily::text, 'null'));

  -- AC-8: every drink in the row is live and carries a collection tag; a
  -- drink with two of the tags appears once.
  v_report := v_report || pg_temp.line(
    (select count(*) from public.active_seasonal_collection(v_today, 'en', false, 20))
      = (select count(distinct id) from public.active_seasonal_collection(v_today, 'en', false, 20)),
    'AC-8 no drink appears twice', 'distinct ids');
  v_report := v_report || pg_temp.line(
    not exists (
      select 1 from public.active_seasonal_collection(v_today, 'en', false, 20) a
      where not exists (
        select 1 from public.seasonal_collection_tags ct
        join public.recipe_tags rt on rt.tag_id = ct.tag_id
        join public.recipes r on r.id = rt.recipe_id and r.deleted_at is null
        where ct.collection_id = v_winner and r.id = a.id)),
    'AC-8 every drink is live and tagged into the collection', 'membership');

  -- AC-5: the order is stable for a date (repeat call, same order).
  v_report := v_report || pg_temp.line(
    (select string_agg(id::text, ',') from public.active_seasonal_collection(v_today))
      is not distinct from (select string_agg(id::text, ',') from public.active_seasonal_collection(v_today)),
    'AC-5 same date gives the same order', 'repeat');

  -- page_limit is clamped to 1..20.
  v_report := v_report || pg_temp.line(
    v_winner is null
      or ((select count(*) from public.active_seasonal_collection(v_today, 'en', false, 0)) = 1
          and (select count(*) from public.active_seasonal_collection(v_today, 'en', false, 500)) <= 20),
    'page_limit is clamped to 1 to 20', 'limits');

  -- AC-13: names fall back to en for a locale with no row (rows exist for
  -- all 9 today, so delete one inside the rollback).
  if v_winner is not null then
    delete from public.seasonal_collection_translations where collection_id = v_winner and locale = 'fr';
    v_report := v_report || pg_temp.line(
      (select max(collection_name) from public.active_seasonal_collection(v_today, 'fr'))
        = (select name from public.seasonal_collection_translations where collection_id = v_winner and locale = 'en'),
      'AC-13 a missing translation falls back to en', 'fr removed');
  end if;

  -- Invariant: a soft deleted drink never appears.
  select a.id into v_drink from public.active_seasonal_collection(v_today) a limit 1;
  if v_drink is not null then
    update public.recipes set deleted_at = now() where id = v_drink;
    v_report := v_report || pg_temp.line(
      not exists (select 1 from public.active_seasonal_collection(v_today, 'en', false, 20) a where a.id = v_drink),
      'Invariant a soft deleted drink is left out', v_drink::text);
  end if;

  -- Grants: the public function works for anon; the winner helper does not.
  v_res := pg_temp.run_as('anon', 'select count(*)::text from public.active_seasonal_collection()');
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'Grant anon can call active_seasonal_collection', v_res);
  v_res := pg_temp.run_as('authenticated', format('select public.seasonal_winner_for_date(%L, false)::text', '2030-01-01'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'Grant authenticated cannot call the unclamped winner', v_res);

  raise exception 'active_seasonal_collection_check report:%', v_report;
end;
$check$;

rollback;
