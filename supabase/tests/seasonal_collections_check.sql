-- Hand run database checks for spec 0080 (drink of the day and seasonal
-- picks), build plan task 2 (AC-7 window shape, AC-8 tag links, AC-13
-- translations and the en row invariant, AC-17 write denial).
-- Paste into the Supabase SQL editor after applying
-- 20261203130000_seasonal_collections.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the test inserts and the tag delete below are rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>. Every statement passed to
-- run_as or try_sql returns a row, because they read it with execute ... into.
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

-- Runs as the current (owner) role, so only constraints can refuse it.
create function pg_temp.try_sql(p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  begin
    execute p_sql into v_out;
  exception when others then
    return 'ERR:' || sqlstate || ':' || sqlerrm;
  end;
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
  v_n int;
  v_res text;
  v_xmas uuid := (select id from public.seasonal_collections where slug = 'christmas');
  v_tag uuid;
begin
  -- Seed shape.
  select count(*) into v_n from public.seasonal_collections;
  v_report := v_report || pg_temp.line(v_n = 17, 'Seed 17 collections', format('n=%s', v_n));
  select count(*) into v_n from public.seasonal_collection_tags;
  v_report := v_report || pg_temp.line(v_n = 46, 'Seed 46 tag links (every seed tag exists today)', format('n=%s', v_n));
  select count(*) into v_n from public.seasonal_collection_windows;
  v_report := v_report || pg_temp.line(v_n = 29, 'Seed 29 windows (11 recurring, 18 dated)', format('n=%s', v_n));
  select count(*) into v_n from public.seasonal_collections c
  where not exists (select 1 from public.seasonal_collection_windows w where w.collection_id = c.id)
     or not exists (select 1 from public.seasonal_collection_tags t where t.collection_id = c.id);
  v_report := v_report || pg_temp.line(v_n = 0, 'Seed every collection has a window and a tag', format('missing=%s', v_n));

  -- AC-13 and the en invariant: every collection has an en row and all 9 locales.
  select count(*) into v_n from public.seasonal_collections c
  where not exists (select 1 from public.seasonal_collection_translations t
                    where t.collection_id = c.id and t.locale = 'en');
  v_report := v_report || pg_temp.line(v_n = 0, 'Invariant every collection has an en row', format('missing=%s', v_n));
  select count(*) into v_n from public.seasonal_collections c
  cross join public.supported_locales l
  where not exists (select 1 from public.seasonal_collection_translations t
                    where t.collection_id = c.id and t.locale = l.code);
  v_report := v_report || pg_temp.line(v_n = 0, 'AC-13 every collection carries every supported locale', format('missing=%s', v_n));

  -- AC-7: exactly one window shape.
  v_res := pg_temp.try_sql(format(
    'insert into public.seasonal_collection_windows (collection_id, start_month, start_day, end_month, end_day, starts_on, ends_on)
     values (%L, 12, 1, 12, 25, %L, %L) returning id::text', v_xmas, '2027-12-01', '2027-12-25'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-7 both shapes at once is refused', v_res);
  v_res := pg_temp.try_sql(format(
    'insert into public.seasonal_collection_windows (collection_id, start_month, start_day)
     values (%L, 12, 1) returning id::text', v_xmas));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-7 a half recurring window is refused', v_res);
  v_res := pg_temp.try_sql(format(
    'insert into public.seasonal_collection_windows (collection_id, starts_on, ends_on)
     values (%L, %L, %L) returning id::text', v_xmas, '2027-12-25', '2027-12-01'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-7 a dated window ending before it starts is refused', v_res);
  v_res := pg_temp.try_sql(format(
    'insert into public.seasonal_collection_windows (collection_id, start_month, start_day, end_month, end_day)
     values (%L, 13, 1, 1, 1) returning id::text', v_xmas));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-7 month 13 is refused', v_res);
  v_res := pg_temp.try_sql(format(
    'insert into public.seasonal_collection_windows (collection_id, start_month, start_day, end_month, end_day)
     values (%L, 12, 26, 1, 1) returning id::text', v_xmas));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-7 a year end wrap window is accepted', v_res);
  v_res := pg_temp.try_sql(format(
    'insert into public.seasonal_collection_windows (collection_id, starts_on, ends_on)
     values (%L, %L, %L) returning id::text', v_xmas, '2027-12-25', '2027-12-25'));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-7 a one day dated window is accepted', v_res);

  -- Slug and kind constraints.
  v_res := pg_temp.try_sql('insert into public.seasonal_collections (slug, kind) values (''Bad Slug'', ''season'') returning id::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'Slug format is enforced', v_res);
  v_res := pg_temp.try_sql('insert into public.seasonal_collections (slug, kind) values (''x-test'', ''festival'') returning id::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'Kind is season or holiday', v_res);

  -- AC-8 sanity: live drink counts behind the collections the spec names.
  select count(distinct r.id) into v_n
  from public.seasonal_collection_tags ct
  join public.recipe_tags rt on rt.tag_id = ct.tag_id
  join public.recipes r on r.id = rt.recipe_id and r.deleted_at is null
  where ct.collection_id = v_xmas;
  v_report := v_report || pg_temp.line(v_n >= 8, 'AC-8 Christmas has at least 8 live drinks (a drink with two tags counts once)', format('n=%s', v_n));
  select count(distinct r.id) into v_n
  from public.seasonal_collections c
  join public.seasonal_collection_tags ct on ct.collection_id = c.id
  join public.recipe_tags rt on rt.tag_id = ct.tag_id
  join public.recipes r on r.id = rt.recipe_id and r.deleted_at is null
  where c.slug = 'st-patricks-day';
  v_report := v_report || pg_temp.line(v_n < 8, 'AC-8 St. Patrick''s Day is still thin (under 8)', format('n=%s', v_n));

  -- Tag delete cascades: a removed tag drops out, never fails. recipe_tags
  -- restricts tag deletes, so its links go first (all rolled back).
  select ct.tag_id into v_tag from public.seasonal_collection_tags ct where ct.collection_id = v_xmas limit 1;
  delete from public.recipe_tags where tag_id = v_tag;
  v_res := pg_temp.try_sql(format('delete from public.tags where id = %L returning id::text', v_tag));
  v_report := v_report || pg_temp.line(
    v_res not like 'ERR:%'
      and not exists (select 1 from public.seasonal_collection_tags where tag_id = v_tag),
    'Tag delete cascades out of the collection', v_res);

  -- AC-17: anyone reads, no client role writes.
  v_res := pg_temp.run_as('anon', 'select count(*)::text from public.seasonal_collection_translations');
  v_report := v_report || pg_temp.line(v_res = '153', 'AC-17 anon can read translations', v_res);
  v_res := pg_temp.run_as('authenticated', 'select count(*)::text from public.seasonal_collections');
  v_report := v_report || pg_temp.line(v_res = '17', 'AC-17 authenticated can read collections', v_res);
  v_res := pg_temp.run_as('anon', 'insert into public.seasonal_collections (slug, kind) values (''x-anon'', ''season'') returning id::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-17 anon insert into collections is denied', v_res);
  v_res := pg_temp.run_as('authenticated', 'insert into public.seasonal_collections (slug, kind) values (''x-auth'', ''season'') returning id::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-17 authenticated insert into collections is denied', v_res);
  v_res := pg_temp.run_as('authenticated', 'update public.seasonal_collections set is_enabled = false where slug = ''christmas'' returning id::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-17 authenticated cannot switch a collection off', v_res);
  v_res := pg_temp.run_as('authenticated', 'delete from public.seasonal_collection_tags returning tag_id::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-17 authenticated cannot delete tag links', v_res);
  v_res := pg_temp.run_as('anon', format(
    'insert into public.seasonal_collection_windows (collection_id, starts_on, ends_on) values (%L, %L, %L) returning id::text',
    v_xmas, '2030-01-01', '2030-01-02'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-17 anon insert into windows is denied', v_res);
  v_res := pg_temp.run_as('authenticated', 'update public.seasonal_collection_translations set name = ''x'' returning locale');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-17 authenticated cannot edit translations', v_res);

  raise exception 'seasonal_collections_check report:%', v_report;
end;
$check$;

rollback;
