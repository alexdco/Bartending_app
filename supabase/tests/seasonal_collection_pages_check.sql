-- Hand run database checks for spec 0080 (drink of the day and seasonal
-- picks), build plan task 4 (AC-9 index list, AC-10 collection paging and
-- thin or disabled slugs, AC-13 fallback, AC-14 mode, AC-18 switch off, and
-- the window display rule).
-- Paste into the Supabase SQL editor after applying
-- 20261203150000_seasonal_collection_pages.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the disabled collection and deleted translation below are
-- rolled back. The exception message IS the report: a PASS/FAIL line per
-- check. Errors come back as ERR:<sqlstate>:<message>.
-- Window cases call the internal helper seasonal_window_for_date with fixed
-- dates; the public list is tested on today's UTC date (it clamps).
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

create function pg_temp.win(p_slug text, p_date date)
returns text
language sql
as $$
  select coalesce(
    (select w.starts_on::text || '..' || w.ends_on::text
     from public.seasonal_collections c,
          lateral public.seasonal_window_for_date(c.id, p_date) w
     where c.slug = p_slug),
    'none');
$$;

do $check$
declare
  v_report text := '';
  v_today date := (now() at time zone 'utc')::date;
  v_res text;
  v_n int;
  v_total int;
  v_slug text;
begin
  -- Window display: the containing window, else the next to start.
  v_res := pg_temp.win('new-years-eve', '2027-01-01');
  v_report := v_report || pg_temp.line(v_res = '2026-12-26..2027-01-01', 'Window Jan 1 shows the wrap window that started last year', v_res);
  v_res := pg_temp.win('winter', '2027-02-10');
  v_report := v_report || pg_temp.line(v_res = '2026-12-01..2027-02-28', 'Window Feb 29 end becomes Feb 28 in a non leap year', v_res);
  v_res := pg_temp.win('winter', '2028-02-10');
  v_report := v_report || pg_temp.line(v_res = '2027-12-01..2028-02-29', 'Window Feb 29 end stays in a leap year', v_res);
  v_res := pg_temp.win('summer', '2026-12-03');
  v_report := v_report || pg_temp.line(v_res = '2027-06-01..2027-08-31', 'Window off season shows the next one to start', v_res);
  v_res := pg_temp.win('halloween', '2026-11-01');
  v_report := v_report || pg_temp.line(v_res = '2027-10-17..2027-10-31', 'Window this year''s has ended, next year''s shows', v_res);
  v_res := pg_temp.win('easter', '2026-12-03');
  v_report := v_report || pg_temp.line(v_res = '2027-03-14..2027-03-28', 'Window dated windows use their own dates', v_res);
  v_res := pg_temp.win('easter', '2030-01-01');
  v_report := v_report || pg_temp.line(v_res = 'none', 'Window none left after the last dated window', v_res);

  -- AC-9: only enabled collections with 8 or more drinks (full catalog),
  -- at most one active, and it is the winner.
  v_report := v_report || pg_temp.line(
    not exists (select 1 from public.seasonal_collections_list() l where l.drink_count < 8),
    'AC-9 no listed collection has fewer than 8 drinks', 'min 8');
  v_report := v_report || pg_temp.line(
    not exists (select 1 from public.seasonal_collections_list() l where l.slug = 'st-patricks-day'),
    'AC-9 thin St. Patrick''s Day is left out', 'thin');
  select count(*) into v_n from public.seasonal_collections_list() l where l.is_active;
  v_report := v_report || pg_temp.line(v_n <= 1, 'AC-9 at most one collection is in season now', format('n=%s', v_n));
  v_report := v_report || pg_temp.line(
    coalesce((select l.slug from public.seasonal_collections_list() l where l.is_active), 'none')
      = coalesce((select c.slug from public.seasonal_collections c
                  where c.id = public.seasonal_winner_for_date(v_today, false)), 'none'),
    'AC-9 the active collection is the homepage winner (full catalog)', 'winner');

  -- AC-10: paging, ordering, total, and 404 cases.
  select max(total_count), count(*) into v_total, v_n
  from public.seasonal_collection_recipes('christmas', 'en', false, 48, 0);
  v_report := v_report || pg_temp.line(
    v_n = least(v_total, 48) and v_total >= 8,
    'AC-10 first page is 48 or the whole set, total_count matches', format('n=%s total=%s', v_n, v_total));
  v_report := v_report || pg_temp.line(
    v_total = (select drink_count from public.seasonal_collections_list() where slug = 'christmas'),
    'AC-10 total_count matches the index count', 'christmas');
  v_report := v_report || pg_temp.line(
    (select count(*) from (
       select id from public.seasonal_collection_recipes('christmas', 'en', false, 5, 0)
       intersect
       select id from public.seasonal_collection_recipes('christmas', 'en', false, 5, 5)) x) = 0,
    'AC-10 pages do not overlap', 'offset 0 vs 5');
  v_report := v_report || pg_temp.line(
    (select count(*) from public.seasonal_collection_recipes('st-patricks-day')) = 0,
    'AC-10 a thin collection returns no rows', 'st-patricks-day');
  v_report := v_report || pg_temp.line(
    (select count(*) from public.seasonal_collection_recipes('no-such-slug')) = 0,
    'AC-10 an unknown slug returns no rows', 'no-such-slug');
  v_report := v_report || pg_temp.line(
    (select count(*) from public.seasonal_collection_recipes('christmas', 'en', false, 500, 0)) <= 100
      and (select count(*) from public.seasonal_collection_recipes('christmas', 'en', false, 0, -5)) = 1,
    'page_limit is clamped to 1 to 100 and page_offset to 0 or more', 'limits');
  v_report := v_report || pg_temp.line(
    not exists (
      select 1 from public.seasonal_collection_recipes('christmas', 'en', false, 100, 0) a
      join public.recipes r on r.id = a.id where r.deleted_at is not null),
    'Invariant no soft deleted drink is listed', 'christmas');

  -- AC-14: the mode counts only safe drinks; the list never changes with it.
  select coalesce(max(total_count), 0) into v_n
  from public.seasonal_collection_recipes('christmas', 'en', true, 100, 0);
  v_report := v_report || pg_temp.line(
    v_n = (select count(*) from public.seasonal_collection_members(
             (select id from public.seasonal_collections where slug = 'christmas'), true)),
    'AC-14 the mode lists only mocktail safe drinks', format('safe=%s', v_n));
  v_report := v_report || pg_temp.line(
    not exists (
      select 1 from public.seasonal_collection_recipes('christmas', 'en', true, 100, 0) a
      where a.id not in (select ms.id from public.mocktail_safe_recipes ms)),
    'AC-14 no unsafe drink in the mode', 'christmas');

  -- AC-13: a missing translation falls back to en.
  delete from public.seasonal_collection_translations
  where locale = 'fr' and collection_id = (select id from public.seasonal_collections where slug = 'christmas');
  v_report := v_report || pg_temp.line(
    (select name from public.seasonal_collections_list('fr') where slug = 'christmas')
      = (select t.name from public.seasonal_collection_translations t
         join public.seasonal_collections c on c.id = t.collection_id
         where c.slug = 'christmas' and t.locale = 'en')
    and (select max(collection_name) from public.seasonal_collection_recipes('christmas', 'fr'))
      = (select t.name from public.seasonal_collection_translations t
         join public.seasonal_collections c on c.id = t.collection_id
         where c.slug = 'christmas' and t.locale = 'en'),
    'AC-13 list and page fall back to en', 'fr removed');

  -- AC-18: switching a collection off removes it from the list and its page.
  select l.slug into v_slug from public.seasonal_collections_list() l order by l.slug limit 1;
  update public.seasonal_collections set is_enabled = false where slug = v_slug;
  v_report := v_report || pg_temp.line(
    not exists (select 1 from public.seasonal_collections_list() l where l.slug = v_slug)
      and (select count(*) from public.seasonal_collection_recipes(v_slug)) = 0,
    'AC-18 a disabled collection leaves the list and its page is empty', v_slug);

  -- Grants: the public functions work for anon; the helpers do not.
  v_res := pg_temp.run_as('anon', 'select count(*)::text from public.seasonal_collections_list()');
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'Grant anon can call seasonal_collections_list', v_res);
  v_res := pg_temp.run_as('anon', 'select count(*)::text from public.seasonal_collection_recipes(''winter'')');
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'Grant anon can call seasonal_collection_recipes', v_res);
  v_res := pg_temp.run_as('authenticated',
    'select count(*)::text from public.seasonal_window_for_date(gen_random_uuid(), current_date)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'Grant authenticated cannot call the window helper', v_res);
  v_res := pg_temp.run_as('anon',
    'select count(*)::text from public.seasonal_collection_members(gen_random_uuid(), false)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'Grant anon cannot call the members helper', v_res);

  raise exception 'seasonal_collection_pages_check report:%', v_report;
end;
$check$;

rollback;
