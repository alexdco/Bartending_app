-- Hand run database checks for spec 0068 migration 2 (build plan task 5).
-- Paste into the Supabase SQL editor after applying
-- 20261129140000_display_name_admin_review.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so everything it seeds is rolled back (the pg_net requests the
-- screening triggers queue are rolled back with it). The exception message
-- IS the report: a PASS/FAIL line per check.
-- Spec: docs/specs/0068-display-name-screening/index.md

begin;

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

create function pg_temp.claims(p_user uuid)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false);
$$;

do $check$
declare
  v_report text := '';
  v_admin uuid := gen_random_uuid();
  v_flagged uuid := gen_random_uuid();
  v_stale uuid := gen_random_uuid();
  v_backfill uuid := gen_random_uuid();
  v_res text;
  v_ts timestamptz;
  v_old_ts timestamptz;
  v_count_before int;
  v_count_after int;
  v_n int;
  v_name text;
  v_page jsonb;
begin
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values
    (v_admin, 'authenticated', 'authenticated', 'dn2-check-admin@example.invalid', false, now(), now()),
    (v_flagged, 'authenticated', 'authenticated', 'dn2-check-flagged@example.invalid', false, now(), now()),
    (v_stale, 'authenticated', 'authenticated', 'dn2-check-stale@example.invalid', false, now(), now()),
    (v_backfill, 'authenticated', 'authenticated', 'dn2-check-backfill@example.invalid', false, now(), now());
  insert into public.user_preferences (user_id, is_admin) values (v_admin, true)
  on conflict (user_id) do update set is_admin = true;
  insert into public.user_preferences (user_id, display_name) values (v_flagged, 'Kept'), (v_stale, 'Stale Kept'), (v_backfill, 'Old Name')
  on conflict (user_id) do update set display_name = excluded.display_name;

  v_count_before := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), 'select public.admin_review_count()::text')::int;

  -- AC-3: a flagged candidate lands in the Names group and the badge count.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_flagged), $q$select public.set_display_name('Bad Name')::text$q$);
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_flagged;
  perform public.record_display_name_screening(v_flagged, v_ts, 'flagged', 'test note');

  v_page := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select public.admin_display_name_review_queue()::text')::jsonb;
  select count(*) into v_n from jsonb_array_elements(v_page -> 'rows') r
  where r ->> 'user_id' = v_flagged::text and r ->> 'label' = 'flagged'
    and r ->> 'candidate' = 'Bad Name' and r ->> 'approved_name' = 'Kept' and r ->> 'flag_note' = 'test note';
  v_report := v_report || format(E'\n%s AC-3 flagged row in the queue with note', case when v_n = 1 then 'PASS' else 'FAIL' end);

  v_count_after := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), 'select public.admin_review_count()::text')::int;
  v_report := v_report || format(E'\n%s AC-3 badge count rises by one (%s -> %s)', case when v_count_after = v_count_before + 1 then 'PASS' else 'FAIL' end, v_count_before, v_count_after);

  -- Non admins are refused.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_flagged), 'select public.admin_display_name_review_queue()::text');
  v_report := v_report || format(E'\n%s queue forbidden to non admins (%s)', case when v_res like '%forbidden%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_flagged),
    format('select public.admin_approve_display_name(%L, %L)', v_flagged, v_ts));
  v_report := v_report || format(E'\n%s approve forbidden to non admins (%s)', case when v_res like '%forbidden%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb,
    format('select public.admin_reset_display_name(%L, %L)', v_flagged, v_ts));
  v_report := v_report || format(E'\n%s reset denied to anon (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), 'select count(*)::text from public.admin_display_name_review_candidates()');
  v_report := v_report || format(E'\n%s candidates function not callable by clients (%s)', case when v_res like '%permission denied%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), 'select public.admin_display_name_review_queue(p_limit => 0)::text');
  v_report := v_report || format(E'\n%s queue rejects a bad limit (%s)', case when v_res like '%invalid_input%' then 'PASS' else 'FAIL' end, v_res);

  -- AC-4: Reset clears both names and the limits.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_reset_display_name(%L, %L)', v_flagged, v_ts));
  select coalesce(display_name, 'null') into v_name from public.user_preferences where user_id = v_flagged;
  select count(*) into v_n from public.user_display_name_moderation
  where user_id = v_flagged and status is null and pending_display_name is null and changed_at is null
    and not first_rename_used and flagged_count = 0 and candidate_count = 0
    and flag_window_started_at is null and candidate_window_started_at is null;
  v_report := v_report || format(E'\n%s AC-4 reset clears names and limits (%s, %s)', case when v_res = 'reset' and v_name = 'null' and v_n = 1 then 'PASS' else 'FAIL' end, v_res, v_name);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb,
    format($q$select count(*)::text from public.get_display_names(array[%L]::uuid[])$q$, v_flagged));
  v_report := v_report || format(E'\n%s AC-4 reset person shows the fallback (rows %s)', case when v_res = '0' then 'PASS' else 'FAIL' end, v_res);

  -- AC-4: Approve publishes the candidate and counts as the rename.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_flagged), $q$select public.set_display_name('Second Pick')::text$q$);
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_flagged;
  perform public.record_display_name_screening(v_flagged, v_ts, 'flagged', 'test note');
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_approve_display_name(%L, %L)', v_flagged, v_ts));
  select display_name into v_name from public.user_preferences where user_id = v_flagged;
  select count(*) into v_n from public.user_display_name_moderation
  where user_id = v_flagged and status is null and changed_at > now() - interval '1 minute';
  v_report := v_report || format(E'\n%s AC-4 approve publishes and counts (%s, %s)', case when v_res = 'approved' and v_name = 'Second Pick' and v_n = 1 then 'PASS' else 'FAIL' end, v_res, v_name);

  -- AC-4: a replaced candidate makes the old row stale.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_stale), $q$select public.set_display_name('Old Bad')::text$q$);
  select submitted_at into v_old_ts from public.user_display_name_moderation where user_id = v_stale;
  perform public.record_display_name_screening(v_stale, v_old_ts, 'flagged', 'test note');
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_stale), $q$select public.set_display_name('New Try')::text$q$);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_approve_display_name(%L, %L)', v_stale, v_old_ts));
  select display_name into v_name from public.user_preferences where user_id = v_stale;
  v_report := v_report || format(E'\n%s AC-4 approve on a replaced candidate is stale (%s, %s)', case when v_res = 'stale' and v_name = 'Stale Kept' then 'PASS' else 'FAIL' end, v_res, v_name);
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_stale), $q$select public.set_display_name('Stale Kept')::text$q$);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_reset_display_name(%L, %L)', v_stale, v_old_ts));
  select display_name into v_name from public.user_preferences where user_id = v_stale;
  v_report := v_report || format(E'\n%s AC-4 reset on a cancelled candidate is stale (%s, %s)', case when v_res = 'stale' and v_name = 'Stale Kept' then 'PASS' else 'FAIL' end, v_res, v_name);

  -- AC-10 and AC-12: a pending backfill row older than 6 hours is "Not
  -- screened" and an existing name, and stays visible.
  insert into public.user_display_name_moderation (user_id, pending_display_name, status, submitted_at)
  values (v_backfill, 'Old Name', 'pending', now() - interval '7 hours');
  v_page := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select public.admin_display_name_review_queue()::text')::jsonb;
  select count(*) into v_n from jsonb_array_elements(v_page -> 'rows') r
  where r ->> 'user_id' = v_backfill::text and r ->> 'label' = 'not_screened' and (r ->> 'is_existing_name')::boolean;
  v_report := v_report || format(E'\n%s AC-10 AC-12 old pending backfill is Not screened, Existing name', case when v_n = 1 then 'PASS' else 'FAIL' end);
  v_res := pg_temp.run_as('anon', '{"role":"anon"}'::jsonb,
    format($q$select display_name from public.get_display_names(array[%L]::uuid[])$q$, v_backfill));
  v_report := v_report || format(E'\n%s AC-12 backfill name stays visible while waiting (%s)', case when v_res = 'Old Name' then 'PASS' else 'FAIL' end, v_res);

  -- Ordering: flagged rows come before not screened rows.
  perform pg_temp.run_as('authenticated', pg_temp.claims(v_stale), $q$select public.set_display_name('Bad Again')::text$q$);
  select submitted_at into v_ts from public.user_display_name_moderation where user_id = v_stale;
  perform public.record_display_name_screening(v_stale, v_ts, 'flagged', 'test note');
  v_page := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select public.admin_display_name_review_queue()::text')::jsonb;
  select count(*) into v_n
  from jsonb_array_elements(v_page -> 'rows') with ordinality a(r, i)
  join jsonb_array_elements(v_page -> 'rows') with ordinality b(r, i) on a.i < b.i
  where a.r ->> 'label' = 'not_screened' and b.r ->> 'label' = 'flagged';
  v_report := v_report || format(E'\n%s queue lists flagged before not screened', case when v_n = 0 then 'PASS' else 'FAIL' end);

  -- Paging: a limit of 1 returns one row and a cursor that continues.
  v_page := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select public.admin_display_name_review_queue(p_limit => 1)::text')::jsonb;
  v_report := v_report || format(E'\n%s paging returns a cursor', case when jsonb_array_length(v_page -> 'rows') = 1 and v_page -> 'next_cursor' <> 'null'::jsonb then 'PASS' else 'FAIL' end);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select jsonb_array_length(public.admin_display_name_review_queue(%L, %L, %L, 50) -> %L)::text',
      v_page -> 'next_cursor' ->> 'label', v_page -> 'next_cursor' ->> 'submitted_at', v_page -> 'next_cursor' ->> 'user_id', 'rows'));
  v_report := v_report || format(E'\n%s next page continues after the cursor (%s rows)', case when v_res ~ '^\d+$' then 'PASS' else 'FAIL' end, v_res);

  raise exception 'display_name_admin_review_check report:%', v_report;
end;
$check$;

rollback;
