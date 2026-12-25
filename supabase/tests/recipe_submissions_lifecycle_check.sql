-- Hand run database checks for spec 0064 build plan task 5 (author lifecycle).
-- Paste into the Supabase SQL editor after applying
-- 20261122130000_recipe_submissions_lifecycle.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so everything it seeds is rolled back. The exception message IS
-- the report: a PASS/FAIL line per check. The admin is the first existing
-- user_preferences row with is_admin.
-- Spec: docs/specs/0064-user-submitted-recipes/index.md

begin;

create function pg_temp.try_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql;
  exception when others then
    execute 'reset role';
    return sqlerrm;
  end;
  execute 'reset role';
  return 'ok';
end;
$$;

create function pg_temp.claims(p_user uuid, p_anonymous boolean default false)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous);
$$;

-- Spec 0086: a save_recipe_submission call for one Gin line and 'Shake.', so
-- the edit cap checks differ only in what they test.
create function pg_temp.save_sql(
  p_id uuid,
  p_name text,
  p_version uuid default null,
  p_glass text default null,
  p_note text default null
)
returns text
language sql
as $$
  select format(
    $q$select public.save_recipe_submission(%L, %L, '[{"name":"Gin","measure":"2 oz"}]'::jsonb, 'Shake.', %L, 'alcoholic', %L, null, 'en', null, %L)$q$,
    p_id, p_name, p_glass, p_note, p_version);
$$;

do $check$
declare
  v_report text := '';
  v_author uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_admin uuid;
  v_sub uuid := gen_random_uuid();
  v_sub2 uuid := gen_random_uuid();
  v_res text;
  v_n int;
  v_updated timestamptz;
  v_submitted timestamptz;
  v_usage int;
  v_usage_edits int;
  v_row_edits int;
  -- Spec 0086: a third author with a version, so the edit caps start clean.
  v_editor uuid := gen_random_uuid();
  v_ver uuid := gen_random_uuid();
  v_e1 uuid := gen_random_uuid();
  v_e2 uuid := gen_random_uuid();
  v_e3 uuid := gen_random_uuid();
  v_ret timestamptz;
  v_screening text;
  v_today constant date := (now() at time zone 'utc')::date;
  i int;
  v_ing constant text := '''[{"name":"Gin","measure":"2 oz"}]''::jsonb';
begin
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  if v_admin is null then
    raise exception 'no admin user found; this check needs one';
  end if;

  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values
    (v_author, 'authenticated', 'authenticated', 'lifecycle-check-author@example.invalid', false, now(), now()),
    (v_other, 'authenticated', 'authenticated', 'lifecycle-check-other@example.invalid', false, now(), now());
  insert into public.user_preferences (user_id, display_name) values (v_author, 'Sam'), (v_other, 'Kim')
  on conflict (user_id) do update set display_name = excluded.display_name;

  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.save_recipe_submission(%L, 'Lifecycle Sour', %s, 'Shake.', null, 'alcoholic', null, null, 'ja', null)$q$,
    v_sub, v_ing));
  select s.updated_at, s.submitted_at into v_updated, v_submitted
  from public.recipe_submissions s where s.id = v_sub;

  -- AC-13: reject needs a reason of 1 to 500 characters.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, '   ', %L)$q$, v_sub, v_updated));
  v_report := v_report || format(E'\n%s AC-13 blank reason gets invalid_reason (%s)',
    case when v_res = 'invalid_reason' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, %L, %L)$q$, v_sub, repeat('r', 501), v_updated));
  v_report := v_report || format(E'\n%s AC-13 501 character reason gets invalid_reason (%s)',
    case when v_res = 'invalid_reason' then 'PASS' else 'FAIL' end, v_res);

  -- AC-23: a non admin can't reject.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_other), format(
    $q$select public.admin_reject_recipe_submission(%L, 'No.', %L)$q$, v_sub, v_updated));
  v_report := v_report || format(E'\n%s AC-23 non admin reject gets not_admin (%s)',
    case when v_res = 'not_admin' then 'PASS' else 'FAIL' end, v_res);

  -- AC-14: a wrong updated_at is stale and writes nothing.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, 'No.', %L)$q$, v_sub, v_updated - interval '1 second'));
  select count(*) into v_n from public.recipe_submissions s where s.id = v_sub and s.status = 'pending';
  v_report := v_report || format(E'\n%s AC-14 stale updated_at gets stale, still pending (%s)',
    case when v_res = 'stale' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);

  -- AC-13: a valid reject sets status, reason, reviewed_at.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, '  Needs a measure for the gin.  ', %L)$q$, v_sub, v_updated));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_sub and s.status = 'rejected' and s.rejection_reason = 'Needs a measure for the gin.'
    and s.reviewed_at is not null and s.updated_at > v_updated;
  v_report := v_report || format(E'\n%s AC-13 reject sets status, trimmed reason, reviewed_at, new updated_at (%s)',
    case when v_res = 'ok' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);

  -- AC-14: rejecting a row that is no longer pending is stale.
  select s.updated_at into v_updated from public.recipe_submissions s where s.id = v_sub;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, 'Again.', %L)$q$, v_sub, v_updated));
  v_report := v_report || format(E'\n%s AC-14 reject of a rejected row gets stale (%s)',
    case when v_res = 'stale' then 'PASS' else 'FAIL' end, v_res);

  -- AC-13: the author reads the reason.
  perform set_config('request.jwt.claims', pg_temp.claims(v_author)::text, true);
  execute 'set local role authenticated';
  select count(*) into v_n from public.fetch_my_recipe_submissions() m
  where m.id = v_sub and m.status = 'rejected' and m.rejection_reason = 'Needs a measure for the gin.';
  execute 'reset role';
  v_report := v_report || format(E'\n%s AC-13 author sees the rejection reason',
    case when v_n = 1 then 'PASS' else 'FAIL' end);

  -- AC-6: edit and resubmit puts it back to pending, clears the reason and
  -- reviewed_at, resets submitted_at, and keeps locale. Spec 0086 AC-5: it is
  -- a counted edit and never uses the daily new cap.
  select u.count, u.edit_count into v_usage, v_usage_edits from public.recipe_submission_usage u
  where u.user_id = v_author and u.day = (now() at time zone 'utc')::date;
  select s.edit_count into v_row_edits from public.recipe_submissions s where s.id = v_sub;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.save_recipe_submission(%L, 'Lifecycle Sour', '[{"name":"Gin","measure":"2 oz"},{"name":"Lemon","measure":"1 oz"}]'::jsonb, 'Shake hard.', null, 'alcoholic', null, null, 'en', null)$q$,
    v_sub));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_sub and s.status = 'pending' and s.rejection_reason is null and s.reviewed_at is null
    and s.submitted_at > v_submitted and s.locale = 'ja' and s.text_screening = 'pending'
    and s.instructions = 'Shake hard.';
  v_report := v_report || format(E'\n%s AC-6 resubmit is pending, reason cleared, new submitted_at, locale kept (%s)',
    case when v_res = 'ok' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);
  select count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_author and u.day = (now() at time zone 'utc')::date
    and u.count = v_usage and u.edit_count = v_usage_edits + 1;
  select v_n * 10 + count(*) into v_n from public.recipe_submissions s
  where s.id = v_sub and s.edit_count = v_row_edits + 1
    and s.edit_day = (now() at time zone 'utc')::date;
  v_report := v_report || format(E'\n%s 0086 AC-5 resubmit leaves count, adds 1 to both edit counts (%s)',
    case when v_n = 11 then 'PASS' else 'FAIL' end, v_n);

  -- AC-14: the admin's earlier token is now stale for approve and reject.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, 'No.', %L)$q$, v_sub, v_updated));
  v_report := v_report || format(E'\n%s AC-14 reject with the pre edit token gets stale (%s)',
    case when v_res = 'stale' then 'PASS' else 'FAIL' end, v_res);

  -- AC-6: withdraw. Another user's id reads as not_found and deletes nothing.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_other), format(
    $q$select public.withdraw_recipe_submission(%L)$q$, v_sub));
  select count(*) into v_n from public.recipe_submissions s where s.id = v_sub;
  v_report := v_report || format(E'\n%s AC-6 withdraw of another user''s row gets not_found (%s)',
    case when v_res = 'not_found' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);

  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author, true), format(
    $q$select public.withdraw_recipe_submission(%L)$q$, v_sub));
  v_report := v_report || format(E'\n%s AC-4 anonymous withdraw gets anonymous (%s)',
    case when v_res = 'anonymous' then 'PASS' else 'FAIL' end, v_res);
  v_report := v_report || format(E'\n%s AC-4 anon role has no execute on withdraw',
    case when not has_function_privilege('anon', 'public.withdraw_recipe_submission(uuid)', 'execute')
    then 'PASS' else 'FAIL' end);

  -- AC-6 + AC-18: withdraw still works while blocked; the day's count stays.
  update public.user_preferences set submissions_blocked_at = now() where user_id = v_author;
  select u.count into v_usage from public.recipe_submission_usage u
  where u.user_id = v_author and u.day = (now() at time zone 'utc')::date;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.withdraw_recipe_submission(%L)$q$, v_sub));
  select count(*) into v_n from public.recipe_submissions s where s.id = v_sub;
  v_report := v_report || format(E'\n%s AC-6 withdraw while blocked deletes the row (%s)',
    case when v_res = 'ok' and v_n = 0 then 'PASS' else 'FAIL' end, v_res);
  select count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_author and u.day = (now() at time zone 'utc')::date and u.count = v_usage;
  v_report := v_report || format(E'\n%s AC-5 withdraw does not lower the daily count',
    case when v_n = 1 then 'PASS' else 'FAIL' end);
  update public.user_preferences set submissions_blocked_at = null where user_id = v_author;

  -- AC-6: an approved row can't be withdrawn.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.save_recipe_submission(%L, 'Lifecycle Fizz', %s, 'Build.', null, 'alcoholic', null, null, 'en', null)$q$,
    v_sub2, v_ing));
  select s.updated_at into v_updated from public.recipe_submissions s where s.id = v_sub2;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_approve_recipe_submission(%L, %L, %L, 'Lifecycle Fizz', 'Build.', null, 'alcoholic', null, '[{"name":"Gin","measure":"2 oz","sortOrder":0}]'::jsonb, '[]'::jsonb)$q$,
    v_sub2, v_updated, gen_random_uuid()));
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.withdraw_recipe_submission(%L)$q$, v_sub2));
  select count(*) into v_n from public.recipe_submissions s where s.id = v_sub2 and s.status = 'approved';
  v_report := v_report || format(E'\n%s AC-6 withdraw of an approved row gets not_editable (%s)',
    case when v_res = 'not_editable' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);

  -- Spec 0086: edits and the daily cap. ------------------------------------------
  -- v_editor starts with no usage. v_e1 is a plain submission, v_e2 comes
  -- from version v_ver.
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values (v_editor, 'authenticated', 'authenticated', 'lifecycle-check-editor@example.invalid', false, now(), now());
  insert into public.user_preferences (user_id, display_name) values (v_editor, 'Eve')
  on conflict (user_id) do update set display_name = excluded.display_name;
  insert into public.recipe_versions (id, user_id, recipe_id, original_name, name, instructions, origin)
  values (v_ver, v_editor, null, 'Edit Check', 'Edit Check Mine', 'Stir.', 'recipe_page');

  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e1, 'Edit One'));
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e2, 'Edit Two', v_ver));

  -- AC-1: a create that fails version_pending uses no slot and writes nothing.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e3, 'Edit Three', v_ver));
  select count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.count = 2;
  select v_n * 10 + count(*) into v_n from public.recipe_submissions s where s.id = v_e3;
  v_report := v_report || format(E'\n%s 0086 AC-1 version_pending create leaves count at 2, no row (%s, %s)',
    case when v_res = 'version_pending' and v_n = 10 then 'PASS' else 'FAIL' end, v_res, v_n);

  -- AC-2, AC-3: five changed edits succeed, the sixth gets edit_cap and
  -- writes nothing; count never moves.
  v_n := 0;
  for i in 1..5 loop
    v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e1, 'Edit One ' || i));
    if v_res = 'ok' then v_n := v_n + 1; end if;
  end loop;
  v_report := v_report || format(E'\n%s 0086 AC-3 five changed edits succeed (%s of 5)',
    case when v_n = 5 then 'PASS' else 'FAIL' end, v_n);
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e1, 'Edit One 6'));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e1 and s.name = 'Edit One 5' and s.edit_count = 5 and s.edit_day = v_today;
  v_report := v_report || format(E'\n%s 0086 AC-3 the sixth edit gets edit_cap, row unchanged (%s)',
    case when v_res = 'edit_cap' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);
  select count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.count = 2 and u.edit_count = 5;
  v_report := v_report || format(E'\n%s 0086 AC-2 edits leave count at 2, usage edit_count 5',
    case when v_n = 1 then 'PASS' else 'FAIL' end);

  -- AC-3: on another UTC day the first counted edit starts again at 1.
  update public.recipe_submissions set edit_day = v_today - 1 where id = v_e1;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e1, 'Edit One 7'));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e1 and s.name = 'Edit One 7' and s.edit_count = 1 and s.edit_day = v_today;
  v_report := v_report || format(E'\n%s 0086 AC-3 an edit_day of yesterday resets to edit_count 1 (%s)',
    case when v_res = 'ok' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);

  -- AC-4: at 20 user edits the next edit gets edit_daily_cap and writes nothing.
  update public.recipe_submission_usage set edit_count = 20 where user_id = v_editor and day = v_today;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e1, 'Edit One 8'));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e1 and s.name = 'Edit One 7' and s.edit_count = 1;
  select v_n * 10 + count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.edit_count = 20 and u.count = 2;
  v_report := v_report || format(E'\n%s 0086 AC-4 the 21st user edit gets edit_daily_cap, nothing written (%s, %s)',
    case when v_res = 'edit_daily_cap' and v_n = 11 then 'PASS' else 'FAIL' end, v_res, v_n);
  update public.recipe_submission_usage set edit_count = 6 where user_id = v_editor and day = v_today;

  -- AC-6: an unchanged save of a pending row (empty glass and note, no photo,
  -- padded name) is a no op, even after a skipped screening.
  update public.recipe_submissions set text_screening = 'skipped' where id = v_e1;
  select s.updated_at, s.submitted_at into v_updated, v_submitted
  from public.recipe_submissions s where s.id = v_e1;
  perform set_config('request.jwt.claims', pg_temp.claims(v_editor)::text, true);
  execute 'set local role authenticated';
  select r.updated_at into v_ret
  from public.save_recipe_submission(v_e1, '  Edit One 7 ', '[{"name":" Gin ","measure":"2 oz"}]'::jsonb,
    'Shake.', '  ', 'alcoholic', '', null, 'en', null, null) r;
  execute 'reset role';
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e1 and s.edit_count = 1 and s.updated_at = v_updated
    and s.submitted_at = v_submitted and s.text_screening = 'skipped';
  select v_n * 10 + count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.edit_count = 6 and u.count = 2;
  v_report := v_report || format(E'\n%s 0086 AC-6 unchanged pending save is a no op, returns the stored updated_at (%s)',
    case when v_n = 11 and v_ret = v_updated then 'PASS' else 'FAIL' end, v_n);

  -- AC-9: admin reject leaves the edit counts alone.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_reject_recipe_submission(%L, 'Needs a garnish.', %L)$q$, v_e1, v_updated));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e1 and s.status = 'rejected' and s.edit_count = 1 and s.edit_day = v_today;
  v_report := v_report || format(E'\n%s 0086 AC-9 admin reject leaves edit_day and edit_count (%s)',
    case when v_res = 'ok' and v_n = 1 then 'PASS' else 'FAIL' end, v_res);

  -- AC-6: the same unchanged save of a rejected row sends it again, counted.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e1, 'Edit One 7'));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e1 and s.status = 'pending' and s.edit_count = 2 and s.rejection_reason is null
    and s.text_screening = 'pending' and s.submitted_at > v_submitted;
  select v_n * 10 + count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.edit_count = 7 and u.count = 2;
  v_report := v_report || format(E'\n%s 0086 AC-6 unchanged rejected save goes back to pending, counted (%s, %s)',
    case when v_res = 'ok' and v_n = 11 then 'PASS' else 'FAIL' end, v_res, v_n);

  -- AC-5: a rejected resubmit whose version already has a pending row gets
  -- version_pending, both edit counts unchanged.
  update public.recipe_submissions set status = 'rejected', rejection_reason = 'Too sweet' where id = v_e2;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e3, 'Edit Three', v_ver));
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e2, 'Edit Two again'));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e2 and s.status = 'rejected' and s.edit_count = 0;
  select v_n * 10 + count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.edit_count = 7 and u.count = 3;
  v_report := v_report || format(E'\n%s 0086 AC-5 rejected resubmit gets version_pending, counts unchanged (%s, %s)',
    case when v_res = 'version_pending' and v_n = 11 then 'PASS' else 'FAIL' end, v_res, v_n);

  -- AC-5: with 5 other pending, a rejected resubmit gets pending_cap, counts
  -- unchanged. Pending so far: v_e1 and v_e3; three more reach 5.
  for i in 1..3 loop
    v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(gen_random_uuid(), 'Edit Filler ' || i));
  end loop;
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_editor), pg_temp.save_sql(v_e2, 'Edit Two again'));
  select count(*) into v_n from public.recipe_submissions s
  where s.id = v_e2 and s.status = 'rejected' and s.edit_count = 0;
  select v_n * 10 + count(*) into v_n from public.recipe_submission_usage u
  where u.user_id = v_editor and u.day = v_today and u.edit_count = 7 and u.count = 6;
  v_report := v_report || format(E'\n%s 0086 AC-5 rejected resubmit at 5 other pending gets pending_cap, counts unchanged (%s, %s)',
    case when v_res = 'pending_cap' and v_n = 11 then 'PASS' else 'FAIL' end, v_res, v_n);

  raise exception E'recipe submissions lifecycle check report (rolled back):%', v_report;
end;
$check$;

rollback;
