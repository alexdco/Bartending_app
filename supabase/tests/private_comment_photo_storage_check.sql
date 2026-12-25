-- Hand run database checks for spec 0067 (private comment photo storage),
-- build task 2. Paste into the Supabase SQL editor after applying
-- 20261129120000_private_comment_photo_storage.sql.
--
-- Runs inside begin ... rollback; the DO block always ends by raising an
-- exception whose message IS the report (a PASS/FAIL line per check).
-- Every case checks both can_view_comment_photo_object and the storage
-- select policy itself (rows visible in storage.objects under that caller).
-- Spec: docs/specs/0067-private-comment-photo-storage.md

begin;

-- Sets the caller: p_user null means no session (role anon).
create function pg_temp.become(p_user uuid, p_anonymous boolean)
returns void
language plpgsql
as $fn$
begin
  if p_user is null then
    perform set_config('request.jwt.claims', '', true);
    execute 'set local role anon';
  else
    perform set_config('request.jwt.claims',
      json_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', p_anonymous)::text, true);
    execute 'set local role authenticated';
  end if;
end;
$fn$;

-- One PASS/FAIL line: the function and the policy must both match p_expected.
create function pg_temp.check(
  p_label text, p_user uuid, p_anonymous boolean, p_path text, p_expected boolean)
returns text
language plpgsql
as $fn$
declare
  v_fn boolean;
  v_policy boolean;
begin
  perform pg_temp.become(p_user, p_anonymous);
  v_fn := public.can_view_comment_photo_object(p_path);
  select exists (
    select 1 from storage.objects o where o.bucket_id = 'comment-photos' and o.name = p_path
  ) into v_policy;
  execute 'reset role';

  return E'\n' ||
    case when v_fn = p_expected and v_policy = p_expected then 'PASS ' else 'FAIL ' end ||
    p_label || ' (function ' || v_fn || ', policy ' || v_policy || ', expected ' || p_expected || ')';
end;
$fn$;

do $check$
declare
  v_author uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_guest uuid := gen_random_uuid();
  v_reporter uuid := gen_random_uuid();
  v_blocker uuid := gen_random_uuid();
  v_admin uuid;
  v_recipe uuid;
  v_comment uuid;
  v_approved_id uuid;
  v_flagged_id uuid;
  v_approved text;
  v_pending text;
  v_flagged text;
  v_unattached text;
  v_ok boolean;
  v_count integer;
  v_report text := '';
begin
  select r.id into v_recipe from public.recipes r where r.deleted_at is null limit 1;
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;

  insert into auth.users (id, aud, role, email, created_at, is_anonymous)
  select id, 'authenticated', 'authenticated', 'qz-cps-' || id || '@example.test',
         now() - interval '2 days', id = v_guest
  from unnest(array[v_author, v_other, v_guest, v_reporter, v_blocker]) as id;

  v_approved := v_author || '/' || gen_random_uuid() || '.jpg';
  v_pending := v_author || '/' || gen_random_uuid() || '.jpg';
  v_flagged := v_author || '/' || gen_random_uuid() || '.jpg';
  v_unattached := v_author || '/' || gen_random_uuid() || '.jpg';

  insert into public.comments (user_id, recipe_id, body, moderation_status)
  values (v_author, v_recipe, 'qz private photo storage check', 'approved')
  returning id into v_comment;

  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_author, v_approved, 0, 100, 100, 'approved')
  returning id into v_approved_id;
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_author, v_pending, 1, 100, 100, 'pending');
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_author, v_flagged, 2, 100, 100, 'flagged')
  returning id into v_flagged_id;

  -- The objects themselves, so the policy can be tested, not only the function.
  insert into storage.objects (bucket_id, name)
  select 'comment-photos', n from unnest(array[v_approved, v_pending, v_flagged, v_unattached]) as n;

  -- The reporter reported the approved photo; the blocker blocked its author.
  insert into public.content_reports
    (reporter_id, target_kind, photo_id, content_author_id, reason, counts_toward_hide)
  values (v_reporter, 'photo', v_approved_id, v_author, 'spam', false);
  insert into public.user_blocks (blocker_id, blocked_id) values (v_blocker, v_author);

  -- No session (anon role): only approved, visible photos (AC-3).
  v_report := v_report
    || pg_temp.check('no session: approved', null, false, v_approved, true)
    || pg_temp.check('no session: pending', null, false, v_pending, false)
    || pg_temp.check('no session: flagged', null, false, v_flagged, false)
    || pg_temp.check('no session: unattached', null, false, v_unattached, false);

  -- Guest with an anonymous session (AC-2, AC-3).
  v_report := v_report
    || pg_temp.check('guest: approved', v_guest, true, v_approved, true)
    || pg_temp.check('guest: pending', v_guest, true, v_pending, false)
    || pg_temp.check('guest: flagged', v_guest, true, v_flagged, false)
    || pg_temp.check('guest: unattached', v_guest, true, v_unattached, false);

  -- Another signed in user (AC-3).
  v_report := v_report
    || pg_temp.check('other user: approved', v_other, false, v_approved, true)
    || pg_temp.check('other user: pending', v_other, false, v_pending, false)
    || pg_temp.check('other user: flagged', v_other, false, v_flagged, false)
    || pg_temp.check('other user: unattached', v_other, false, v_unattached, false);

  -- Reported by the caller, and a blocked author (AC-3).
  v_report := v_report
    || pg_temp.check('reporter: approved photo they reported', v_reporter, false, v_approved, false)
    || pg_temp.check('blocker: approved photo by blocked author', v_blocker, false, v_approved, false);

  -- The author (AC-4, AC-4a).
  v_report := v_report
    || pg_temp.check('author: own approved', v_author, false, v_approved, true)
    || pg_temp.check('author: own pending', v_author, false, v_pending, true)
    || pg_temp.check('author: own unattached', v_author, false, v_unattached, true)
    || pg_temp.check('author: own flagged', v_author, false, v_flagged, false);

  -- The author still gets the flagged row (the "Under review" tile).
  perform pg_temp.become(v_author, false);
  v_ok := public.photo_own_visible(v_flagged_id);
  execute 'reset role';
  v_report := v_report || E'\n' || case when v_ok then 'PASS ' else 'FAIL ' end
    || 'author: photo_own_visible still true for own flagged row';

  -- The admin signs everything (AC-4).
  if v_admin is null then
    v_report := v_report || E'\nFAIL admin: no admin in user_preferences to test with';
  else
    v_report := v_report
      || pg_temp.check('admin: approved', v_admin, false, v_approved, true)
      || pg_temp.check('admin: pending', v_admin, false, v_pending, true)
      || pg_temp.check('admin: flagged', v_admin, false, v_flagged, true)
      || pg_temp.check('admin: unattached', v_admin, false, v_unattached, true);
  end if;

  -- Key invariant 2a: exactly one select policy on storage.objects for the bucket.
  select count(*) into v_count
  from pg_policies p
  where p.schemaname = 'storage'
    and p.tablename = 'objects'
    and p.cmd in ('SELECT', 'ALL')
    and p.qual like '%comment-photos%';
  v_report := v_report || E'\n' || case when v_count = 1 then 'PASS ' else 'FAIL ' end
    || 'one select policy for comment-photos (found ' || v_count || ')';

  raise exception E'private comment photo storage check report (rolled back):%', v_report;
end;
$check$;

rollback;
