-- Hand run database checks for spec 0110 (community creator pages), slice 2
-- (AC-5 to AC-7, AC-19): get_my_creator_page and set_creator_page_hidden.
-- Paste into the Supabase SQL editor after applying
-- 20261229120000_creator_page_owner_controls.sql, in its own paste.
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
  v_author uuid := gen_random_uuid();   -- owner with a live page
  v_other uuid := gen_random_uuid();    -- signed in, no creator page
  v_guest uuid := gen_random_uuid();    -- anonymous session
  v_recipe uuid := gen_random_uuid();
  v_public_id text;
  v_res text;
  v_mine_sql text := 'select format(''%s|%s|%s'', count(*), bool_or(hidden), max(status)) from public.get_my_creator_page()';
begin
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values
    (v_author, 'authenticated', 'authenticated', 'qz-owner-' || v_author || '@example.test', false, now(), now()),
    (v_other, 'authenticated', 'authenticated', 'qz-owner-' || v_other || '@example.test', false, now(), now()),
    (v_guest, 'authenticated', 'authenticated', null, true, now(), now());

  insert into public.user_preferences (user_id, display_name) values (v_author, 'Qz Owner');
  insert into public.recipes (id, name, instructions, source_id, source, alcoholic_status, submitted_by)
  values (v_recipe, 'Qzowner Drink', 'Stir.', 'qzowner-' || v_recipe, 'community', 'alcoholic', v_author);
  insert into public.user_display_name_moderation (user_id, pending_display_name, status, submitted_at)
  values (v_author, 'Qz Owner', 'pending', now());
  perform public.record_display_name_screening(
    v_author,
    (select m.submitted_at from public.user_display_name_moderation m where m.user_id = v_author),
    'allowed');
  select cp.public_id into v_public_id from public.creator_pages cp where cp.user_id = v_author;

  -- AC-7: the owner reads their own row and status.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res = '1|f|live', 'AC-7 owner reads live status', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false),
    'select public_id from public.get_my_creator_page()');
  v_report := v_report || pg_temp.line(v_res = v_public_id, 'AC-7 owner reads their public_id', v_res);

  -- AC-7, AC-19: no row for someone without a page or an anonymous session.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_other, false), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-7 no row without a creator page', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_guest, true), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-19 no row for an anonymous session', v_res);
  v_res := pg_temp.run_as('anon', null, v_mine_sql);
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501%', 'AC-19 anon cannot call get_my_creator_page', v_res);

  -- AC-19: write errors.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_guest, true),
    'select hidden::text from public.set_creator_page_hidden(true)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:anonymous_not_allowed%', 'AC-19 anonymous write refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_other, false),
    'select hidden::text from public.set_creator_page_hidden(true)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:no_creator_page%', 'AC-19 no_creator_page', v_res);
  v_res := pg_temp.run_as('anon', null, 'select hidden::text from public.set_creator_page_hidden(true)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501%', 'AC-19 anon cannot call the write', v_res);

  -- AC-5: hide, then the page is not found for others and the owner sees hidden.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false),
    'select hidden::text from public.set_creator_page_hidden(true)');
  v_report := v_report || pg_temp.line(v_res = 'true', 'AC-5 hide returns hidden', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res = '1|t|hidden', 'AC-7 status hidden', v_res);
  v_res := pg_temp.run_as('anon', null, format('select count(*) from public.get_creator_page(%L)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-5 hidden page not found for a guest', v_res);
  v_res := pg_temp.run_as('anon', null, format('select coalesce(public.recipe_creator_public_id(%L), ''null'')', v_recipe));
  v_report := v_report || pg_temp.line(v_res = 'null', 'AC-5 hidden page credit is plain', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false),
    format('select format(''%%s|%%s'', is_owner, owner_status) from public.get_creator_page(%L)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = 't|hidden', 'AC-6 owner previews the hidden page', v_res);

  -- AC-5: show again restores the same URL.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false),
    'select hidden::text from public.set_creator_page_hidden(false)');
  v_report := v_report || pg_temp.line(v_res = 'false', 'AC-5 show returns visible', v_res);
  v_res := pg_temp.run_as('anon', null, format('select public_id from public.get_creator_page(%L)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = v_public_id, 'AC-5 same URL after showing', v_res);

  -- AC-7: status order (submissions_blocked beats name_pending beats hidden).
  update public.creator_pages set hidden = true where user_id = v_author;
  update public.user_preferences set display_name = null, submissions_blocked_at = now() where user_id = v_author;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res = '1|t|submissions_blocked', 'AC-7 submissions_blocked first', v_res);
  update public.user_preferences set submissions_blocked_at = null where user_id = v_author;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res = '1|t|name_pending', 'AC-7 name_pending before hidden', v_res);
  update public.user_preferences set display_name = 'Qz Owner' where user_id = v_author;
  update public.recipes set deleted_at = now() where id = v_recipe;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_mine_sql);
  v_report := v_report || pg_temp.line(v_res = '1|t|no_live_recipe', 'AC-7 no_live_recipe before hidden', v_res);

  raise exception '%', case when v_report like '%FAIL%' then 'SOME FAILED' else 'ALL PASS' end || v_report;
end;
$check$;

rollback;
