-- Hand run database checks for spec 0068 migration 1 (build plan task 1).
-- Paste into the Supabase SQL editor after applying
-- 20261129130000_display_name_screening.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so everything it seeds is rolled back, and the pg_net requests
-- the triggers queue are rolled back with it (no real function call). The
-- exception message IS the report: a PASS/FAIL line per check. Service role
-- functions run here as postgres, the way the Edge Function's key reaches them.
-- Spec: docs/specs/0068-display-name-screening/index.md

begin;

-- Runs p_sql as p_role with the given JWT claims. Returns the first column of
-- the first row as text, 'ok' when there is none, or the error message.
create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v_out;
  exception when others then
    execute 'reset role';
    return 'ERR:' || sqlerrm;
  end;
  execute 'reset role';
  return coalesce(v_out, 'ok');
end;
$$;

create function pg_temp.claims(p_user uuid, p_anonymous boolean default false)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous);
$$;

do $check$
declare
  v_report text := '';
  v_user uuid := gen_random_uuid();
  v_anon uuid := gen_random_uuid();
  v_backfill uuid := gen_random_uuid();
  v_res text;
  v_ts timestamptz;
  v_old_ts timestamptz;
  v_n int;
  v_ids text;
  v_name text;
begin
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values
    (v_user, 'authenticated', 'authenticated', 'dn-check-user@example.invalid', false, now(), now()),
    (v_anon, 'authenticated', 'authenticated', null, true, now(), now()),
    (v_backfill, 'authenticated', 'authenticated', 'dn-check-backfill@example.invalid', false, now(), now());
  insert into public.user_preferences (user_id, display_name) values (v_user, 'Sam')
  on conflict (user_id) do update set display_name = excluded.display_name;
  insert into public.user_preferences (user_id, display_name) values (v_backfill, 'Old Name')
  on conflict (user_id) do update set display_name = excluded.display_name;

  -- AC-1: a new name is a pending candidate; others still see the old one.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    $q$select public.set_display_name('Lime Wedge') ->> 'status'$q$);
  v_report := v_report || format(E'\n%s AC-1 set returns pending (%s)', case when v_res = 'pending' then 'PASS' else 'FAIL' end, v_res);

  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb,
    format($q$select display_name from public.get_display_names(array[%L]::uuid[])$q$, v_user));
  v_report := v_report || format(E'\n%s AC-1 guest still sees the approved name (%s)', case when v_res = 'Sam' then 'PASS' else 'FAIL' end, v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    $q$select (public.get_my_display_name() ->> 'pending_display_name') || '/' || (public.get_my_display_name() ->> 'status')$q$);
  v_report := v_report || format(E'\n%s AC-11 owner sees candidate and status (%s)', case when v_res = 'Lime Wedge/pending' then 'PASS' else 'FAIL' end, v_res);

  -- AC-2: an allow verdict publishes it.
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_user;
  v_res := public.record_display_name_screening(v_user, v_ts, 'allowed');
  select display_name into v_res from public.user_preferences where user_id = v_user;
  v_report := v_report || format(E'\n%s AC-2 allowed publishes the candidate (%s)', case when v_res = 'Lime Wedge' then 'PASS' else 'FAIL' end, v_res);
  select count(*) into v_n from public.user_display_name_moderation where user_id = v_user and status is null and submitted_at is null and pending_display_name is null;
  v_report := v_report || format(E'\n%s AC-2 candidate cleared after allow', case when v_n = 1 then 'PASS' else 'FAIL' end);

  -- Invariant 4: a late verdict for an older candidate is discarded.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('First Try')::text$q$);
  select submitted_at into v_old_ts from public.user_display_name_moderation where user_id = v_user;
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('Second Try')::text$q$);
  v_res := coalesce(public.record_display_name_screening(v_user, v_old_ts, 'allowed'), 'null');
  v_report := v_report || format(E'\n%s INV-4 stale verdict returns null (%s)', case when v_res = 'null' then 'PASS' else 'FAIL' end, v_res);
  select display_name into v_res from public.user_preferences where user_id = v_user;
  v_report := v_report || format(E'\n%s INV-4 stale verdict publishes nothing (%s)', case when v_res = 'Lime Wedge' then 'PASS' else 'FAIL' end, v_res);

  -- AC-10: failed keeps it pending with one more attempt; skipped adds none.
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_user;
  update public.user_display_name_moderation set claimed_at = now() where user_id = v_user;
  v_res := public.record_display_name_screening(v_user, v_ts, 'failed');
  select count(*) into v_n from public.user_display_name_moderation
  where user_id = v_user and status = 'pending' and screening_attempts = 1 and claimed_at is null;
  v_report := v_report || format(E'\n%s AC-10 failed stays pending, attempts 1, lease released (%s)', case when v_n = 1 and v_res = 'pending' then 'PASS' else 'FAIL' end, v_res);
  v_res := public.record_display_name_screening(v_user, v_ts, 'skipped');
  select count(*) into v_n from public.user_display_name_moderation
  where user_id = v_user and status = 'pending' and screening_attempts = 1;
  v_report := v_report || format(E'\n%s AC-10 skipped leaves attempts unchanged', case when v_n = 1 then 'PASS' else 'FAIL' end);
  v_report := v_report || format(E'\n%s AC-10 cap 0 reserves nothing', case when public.reserve_display_name_screening(0) = false then 'PASS' else 'FAIL' end);

  -- Claim: trigger mode claims the row once; a second claim inside the lease gets nothing.
  select count(*) into v_n from public.claim_pending_display_names(v_user);
  v_report := v_report || format(E'\n%s claim takes the row (%s)', case when v_n = 1 then 'PASS' else 'FAIL' end, v_n);
  select count(*) into v_n from public.claim_pending_display_names(v_user);
  v_report := v_report || format(E'\n%s claim respects the lease (%s)', case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  -- AC-7: setting the approved name cancels the candidate.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('Lime Wedge') ->> 'status'$q$);
  v_report := v_report || format(E'\n%s AC-7 approved name cancels the candidate (%s)', case when v_res = 'cancelled' then 'PASS' else 'FAIL' end, v_res);

  -- AC-7: clearing is instant and unscreened.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('') ->> 'status'$q$);
  select coalesce(display_name, 'null') into v_name from public.user_preferences where user_id = v_user;
  v_report := v_report || format(E'\n%s AC-7 clear removes the name (%s, %s)', case when v_res = 'cleared' and v_name = 'null' then 'PASS' else 'FAIL' end, v_res, v_name);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name(null) ->> 'status'$q$);
  v_report := v_report || format(E'\n%s AC-7 clearing nothing is unchanged (%s)', case when v_res = 'unchanged' then 'PASS' else 'FAIL' end, v_res);

  -- AC-8: characters and length.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), format('select public.set_display_name(%L)::text', 'Zero' || chr(8203) || 'Width'));
  v_report := v_report || format(E'\n%s AC-8 zero width rejected (%s)', case when v_res like '%invalid_display_name%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), format('select public.set_display_name(%L)::text', 'Bidi' || chr(8238) || 'Name'));
  v_report := v_report || format(E'\n%s AC-8 bidi override rejected (%s)', case when v_res like '%invalid_display_name%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), format('select public.set_display_name(%L)::text', repeat('a', 51)));
  v_report := v_report || format(E'\n%s AC-8 51 characters rejected (%s)', case when v_res like '%invalid_display_name%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('   ')::text$q$);
  v_report := v_report || format(E'\n%s AC-8 whitespace only rejected (%s)', case when v_res like '%invalid_display_name%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), format('select public.set_display_name(%L)::text', 'Tab' || chr(9) || 'Name'));
  v_report := v_report || format(E'\n%s AC-8 control character rejected (%s)', case when v_res like '%invalid_display_name%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('José') ->> 'status'$q$);
  v_report := v_report || format(E'\n%s AC-8 José accepted (%s)', case when v_res = 'pending' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('さくら') ->> 'status'$q$);
  v_report := v_report || format(E'\n%s AC-8 さくら accepted (%s)', case when v_res = 'pending' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('Олег') ->> 'status'$q$);
  v_report := v_report || format(E'\n%s AC-8 Олег accepted (%s)', case when v_res = 'pending' then 'PASS' else 'FAIL' end, v_res);
  -- NFC: a decomposed é (e + combining acute) is stored composed.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_user), format('select public.set_display_name(%L)::text', 'Jose' || chr(769)));
  select pending_display_name into v_res from public.user_display_name_moderation where user_id = v_user;
  v_report := v_report || format(E'\n%s AC-8 NFC normalized (%s chars)', case when v_res = 'José' and char_length(v_res) = 4 then 'PASS' else 'FAIL' end, char_length(v_res));

  -- AC-9: anonymous sessions can't set a name; direct writes are denied.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_anon, true), $q$select public.set_display_name('Guest')::text$q$);
  v_report := v_report || format(E'\n%s AC-9 anonymous rejected (%s)', case when v_res like '%anonymous_not_allowed%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$update public.user_preferences set display_name = 'Direct' where user_id = %L$q$, v_user));
  v_report := v_report || format(E'\n%s AC-9 direct update denied (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$insert into public.user_preferences (user_id, theme) values (%L, 'dark') on conflict (user_id) do update set theme = excluded.theme$q$, v_user));
  v_report := v_report || format(E'\n%s AC-9 theme upsert still works (%s)', case when v_res = 'ok' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$insert into public.user_preferences (user_id, locale) values (%L, 'es') on conflict (user_id) do update set locale = excluded.locale$q$, v_user));
  v_report := v_report || format(E'\n%s AC-9 locale upsert still works (%s)', case when v_res = 'ok' then 'PASS' else 'FAIL' end, v_res);

  -- AC-14: no public path to candidates; only approved names come back.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select count(*)::text from public.user_display_name_moderation$q$);
  v_report := v_report || format(E'\n%s AC-14 moderation table denied to authenticated (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb, $q$select count(*)::text from public.user_display_name_moderation$q$);
  v_report := v_report || format(E'\n%s AC-14 moderation table denied to anon (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb,
    format($q$select count(*)::text from public.get_display_names(array[%L]::uuid[])$q$, v_user));
  v_report := v_report || format(E'\n%s AC-14 user with only a candidate returns no row (%s)', case when v_res = '0' then 'PASS' else 'FAIL' end, v_res);
  select string_agg(quote_literal(gen_random_uuid()::text), ',') into v_ids from generate_series(1, 201);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb,
    format('select count(*)::text from public.get_display_names(array[%s]::uuid[])', v_ids));
  v_report := v_report || format(E'\n%s AC-14 over 200 ids rejected (%s)', case when v_res like '%invalid_input%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$select public.apply_display_name(%L, 'Sneaky')::text$q$, v_user));
  v_report := v_report || format(E'\n%s INV-3 apply_display_name not callable by clients (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format($q$select public.record_display_name_screening(%L, now(), 'allowed')$q$, v_user));
  v_report := v_report || format(E'\n%s INV-3 record not callable by clients (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);

  -- Submission rule: a pending candidate counts as having a name.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    $q$select needs_display_name::text from public.fetch_my_recipe_submission()$q$);
  v_report := v_report || format(E'\n%s 0064 pending candidate means no name needed (%s)', case when v_res = 'false' then 'PASS' else 'FAIL' end, v_res);

  -- AC-12 shape: a flagged backfill row hides the existing name.
  insert into public.user_display_name_moderation (user_id, pending_display_name, status, submitted_at)
  values (v_backfill, 'Old Name', 'pending', now());
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_backfill;
  v_res := public.record_display_name_screening(v_backfill, v_ts, 'flagged', 'test note');
  select coalesce(display_name, 'null') into v_name from public.user_preferences where user_id = v_backfill;
  v_report := v_report || format(E'\n%s AC-12 flagged backfill hides the name (%s, %s)', case when v_res = 'flagged' and v_name = 'null' then 'PASS' else 'FAIL' end, v_res, v_name);

  -- AC-3 shape: a flagged ordinary candidate leaves the approved name alone.
  update public.user_preferences set display_name = 'Kept' where user_id = v_user;
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.set_display_name('Bad Name')::text$q$);
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_user;
  v_res := public.record_display_name_screening(v_user, v_ts, 'flagged', 'test note');
  select display_name into v_name from public.user_preferences where user_id = v_user;
  v_report := v_report || format(E'\n%s AC-3 flagged candidate never published (%s, %s)', case when v_res = 'flagged' and v_name = 'Kept' then 'PASS' else 'FAIL' end, v_res, v_name);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user), $q$select public.get_my_display_name()::text$q$);
  v_report := v_report || format(E'\n%s AC-11 owner never sees the note', case when v_res not like '%test note%' and v_res like '%flagged%' then 'PASS' else 'FAIL' end);

  raise exception 'display_name_screening_check report:%', v_report;
end;
$check$;

rollback;
