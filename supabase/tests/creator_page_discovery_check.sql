-- Hand run database checks for spec 0110 (community creator pages), slice 3
-- (AC-10, AC-14): list_live_creator_pages and the mocktails filtered reads.
-- Paste into the Supabase SQL editor after applying
-- 20261229130000_list_live_creator_pages.sql, in its own paste.
--
-- Runs inside begin ... rollback; the DO block raises its PASS/FAIL report
-- as an exception, so nothing it seeds persists. Booleans print as t/f.
-- Spec: docs/specs/0110-community-creator-pages/index.md

begin;

create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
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

create function pg_temp.claims(p_user uuid, p_anonymous boolean)
returns jsonb
language sql
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous));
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
  v_author uuid := gen_random_uuid();
  v_viewer uuid := gen_random_uuid();
  v_old uuid := gen_random_uuid();
  v_new uuid := gen_random_uuid();
  v_public_id text;
  v_res text;
  v_list_sql text;
begin
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values
    (v_author, 'authenticated', 'authenticated', 'qz-list-' || v_author || '@example.test', false, now(), now()),
    (v_viewer, 'authenticated', 'authenticated', 'qz-list-' || v_viewer || '@example.test', false, now(), now());

  insert into public.user_preferences (user_id, display_name) values (v_author, 'Qz Lister');
  insert into public.recipes (id, name, instructions, source_id, source, alcoholic_status, submitted_by, created_at)
  values
    (v_old, 'Qzlist Old', 'Stir.', 'qzlist-' || v_old, 'community', 'alcoholic', v_author, now() - interval '3 days'),
    (v_new, 'Qzlist New', 'Stir.', 'qzlist-' || v_new, 'community', 'alcoholic', v_author, now() - interval '1 day');
  select cp.public_id into v_public_id from public.creator_pages cp where cp.user_id = v_author;

  v_list_sql := format(
    'select format(''%%s|%%s'', count(*), bool_and(last_modified = (select max(r.created_at) from public.recipes r where r.submitted_by = %L and r.deleted_at is null))) from public.list_live_creator_pages() where public_id = %L',
    v_author, v_public_id);

  -- AC-14: not listed until the name is screened.
  v_res := pg_temp.run_as('anon', null, v_list_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-14 unscreened page is not listed', v_res);

  insert into public.user_display_name_moderation (user_id, pending_display_name, status, submitted_at)
  values (v_author, 'Qz Lister', 'pending', now());
  perform public.record_display_name_screening(
    v_author,
    (select m.submitted_at from public.user_display_name_moderation m where m.user_id = v_author),
    'allowed');

  -- AC-14: listed once live, last_modified = newest live recipe.
  v_res := pg_temp.run_as('anon', null, v_list_sql);
  v_report := v_report || pg_temp.line(v_res = '1|t', 'AC-14 live page listed with lastModified', v_res);

  -- AC-14: a viewer's block never changes the guest list.
  insert into public.user_blocks (blocker_id, blocked_id) values (v_viewer, v_author);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_viewer, false), v_list_sql);
  v_report := v_report || pg_temp.line(v_res = '1|t', 'AC-14 blocks do not change the list', v_res);
  delete from public.user_blocks where blocker_id = v_viewer;

  -- AC-5, AC-14: a hidden page leaves the list.
  update public.creator_pages set hidden = true where user_id = v_author;
  v_res := pg_temp.run_as('anon', null, v_list_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-14 hidden page is not listed', v_res);
  update public.creator_pages set hidden = false where user_id = v_author;

  -- AC-19: only the public id and date come back.
  v_res := (select string_agg(a.attname, ',' order by a.attnum)
            from pg_proc p
            cross join lateral unnest(p.proargnames) with ordinality as a(attname, attnum)
            where p.proname = 'list_live_creator_pages' and p.pronamespace = 'public'::regnamespace);
  v_report := v_report || pg_temp.line(v_res = 'public_id,last_modified', 'AC-19 list returns no user id', coalesce(v_res, 'none'));

  -- AC-10: with only alcoholic recipes, mocktails mode shows zero counts, not not found.
  v_res := pg_temp.run_as('anon', null, format(
    'select format(''%%s|%%s|%%s'', count(*), max(recipe_count), max(rating_count)) from public.get_creator_page(%L, true)',
    v_public_id));
  v_report := v_report || pg_temp.line(v_res = '1|0|0', 'AC-10 mocktails mode keeps the page with zero counts', v_res);
  v_res := pg_temp.run_as('anon', null, format(
    'select count(*) from public.fetch_creator_recipes(%L, ''en'', 20, 0, true)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-10 mocktails list is empty', v_res);
  v_res := pg_temp.run_as('anon', null, format(
    'select max(recipe_count) from public.get_creator_page(%L, false)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = '2', 'AC-10 unfiltered count unchanged', v_res);

  raise exception '%', case when v_report like '%FAIL%' then 'SOME FAILED' else 'ALL PASS' end || v_report;
end;
$check$;

rollback;
