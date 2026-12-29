-- Hand run database checks for spec 0110 (community creator pages), slice 1
-- (AC-1 to AC-4, AC-8, AC-9, AC-11 to AC-13, AC-19).
-- Paste into the Supabase SQL editor after applying
-- 20261228140000_creator_pages.sql, in its own paste (not with the
-- migration: the final exception would roll the migration back too).
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, recipe, rating, and comment is rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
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
  v_author uuid := gen_random_uuid();   -- the creator
  v_viewer uuid := gen_random_uuid();   -- a signed in reader
  v_rater1 uuid := gen_random_uuid();
  v_rater2 uuid := gen_random_uuid();
  v_rater3 uuid := gen_random_uuid();
  v_old uuid := gen_random_uuid();      -- older recipe
  v_new uuid := gen_random_uuid();      -- newer recipe
  v_public_id text;
  v_comment uuid;
  v_res text;
  v_count int;
  v_page_sql text;
begin
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  select id, 'authenticated', 'authenticated', 'qz-creator-' || id || '@example.test', false, now(), now()
  from unnest(array[v_author, v_viewer, v_rater1, v_rater2, v_rater3]) as id;

  insert into public.user_preferences (user_id, display_name)
  values (v_author, 'Qz Creator');

  -- AC-8: the trigger creates the row on the first live community recipe.
  insert into public.recipes (id, name, instructions, source_id, source, alcoholic_status, submitted_by, created_at)
  values (v_old, 'Qzcreator Old', 'Stir.', 'qzcreator-' || v_old, 'community', 'alcoholic', v_author, now() - interval '2 days');

  select cp.public_id into v_public_id from public.creator_pages cp where cp.user_id = v_author;
  v_report := v_report || pg_temp.line(
    v_public_id ~ '^[a-km-np-z2-9]{10}$', 'AC-8 trigger creates a patterned public_id', coalesce(v_public_id, 'none'));

  insert into public.recipes (id, name, instructions, source_id, source, alcoholic_status, submitted_by, created_at)
  values (v_new, 'Qzcreator New', 'Stir.', 'qzcreator-' || v_new, 'community', 'alcoholic', v_author, now() - interval '1 day');

  select count(*) into v_count from public.creator_pages cp where cp.user_id = v_author;
  v_report := v_report || pg_temp.line(v_count = 1, 'AC-8 one row across approvals', v_count::text);

  update public.user_preferences set display_name = 'Qz Creator Renamed' where user_id = v_author;
  v_report := v_report || pg_temp.line(
    (select cp.public_id from public.creator_pages cp where cp.user_id = v_author) = v_public_id,
    'AC-8 rename keeps public_id', 'same id');

  v_page_sql := format(
    'select format(''%%s|%%s|%%s|%%s|%%s|%%s|%%s|%%s'', count(*), max(display_name), max(recipe_count), max(rating_average), max(rating_count), max(comment_count), bool_or(is_owner), max(owner_status)) from public.get_creator_page(%L)',
    v_public_id);

  -- AC-9: no screened_at yet, so not found for a guest and no credit link.
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-3/AC-9 unscreened name is not found', v_res);
  v_res := pg_temp.run_as('anon', null, format('select coalesce(public.recipe_creator_public_id(%L), ''null'')', v_new));
  v_report := v_report || pg_temp.line(v_res = 'null', 'AC-4 unscreened credit stays plain', v_res);

  -- AC-9: an allow verdict sets screened_at.
  insert into public.user_display_name_moderation (user_id, pending_display_name, status, submitted_at)
  values (v_author, 'Qz Creator', 'pending', now());
  perform public.record_display_name_screening(
    v_author,
    (select m.submitted_at from public.user_display_name_moderation m where m.user_id = v_author),
    'allowed');
  v_report := v_report || pg_temp.line(
    (select m.screened_at is not null from public.user_display_name_moderation m where m.user_id = v_author),
    'AC-9 allow verdict sets screened_at', 'record_display_name_screening');

  -- Ratings 5, 4, 4 on the newer recipe; comments for AC-13.
  insert into public.ratings (user_id, recipe_id, score)
  values (v_rater1, v_new, 5), (v_rater2, v_new, 4);

  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(
    v_res = '1|Qz Creator|2||2|0|f|', 'AC-1 under 3 ratings shows no average', v_res);

  insert into public.ratings (user_id, recipe_id, score) values (v_rater3, v_new, 4);

  insert into public.comments (user_id, recipe_id, body) values (v_rater1, v_new, 'qz approved');
  update public.comments set moderation_status = 'approved' where user_id = v_rater1 and recipe_id = v_new;
  insert into public.comments (user_id, recipe_id, body) values (v_rater2, v_new, 'qz pending');
  update public.comments set moderation_status = 'pending' where user_id = v_rater2 and recipe_id = v_new;
  insert into public.comments (user_id, recipe_id, body) values (v_rater3, v_new, 'qz flagged');
  update public.comments set moderation_status = 'flagged' where user_id = v_rater3 and recipe_id = v_new;
  insert into public.comments (user_id, recipe_id, body) values (v_rater3, v_old, null) returning id into v_comment;
  update public.comments set moderation_status = 'approved' where id = v_comment;
  insert into public.comment_photos (comment_id, user_id, storage_path, position, width, height, moderation_status)
  values (v_comment, v_rater3, v_rater3 || '/' || gen_random_uuid() || '.jpg', 0, 100, 100, 'pending');

  -- AC-1, AC-13: 2 recipes, 4.3 from 3 ratings, 1 guest visible comment.
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(
    v_res = '1|Qz Creator|2|4.3|3|1|f|', 'AC-1/AC-13 live page header for a guest', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_viewer, false), v_page_sql);
  v_report := v_report || pg_temp.line(
    v_res = '1|Qz Creator|2|4.3|3|1|f|', 'AC-13 same counts for a signed in reader', v_res);

  -- AC-13: the photo only comment counts once its photo is approved.
  update public.comment_photos set moderation_status = 'approved' where comment_id = v_comment;
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '1|%|2|4.3|3|2|f|', 'AC-13 approved photo comment counts', v_res);

  -- AC-2: newest first, each card with its own rating.
  v_res := pg_temp.run_as('anon', null, format(
    'select string_agg(concat_ws(''/'', base_name, coalesce(rating_average::text, ''-''), rating_count), '','' order by ord) from (select *, row_number() over () as ord from public.fetch_creator_recipes(%L, ''en'', 20, 0)) x',
    v_public_id));
  v_report := v_report || pg_temp.line(
    v_res = 'Qzcreator New/4.3/3,Qzcreator Old/-/0', 'AC-2 list newest first with ratings', v_res);
  v_res := pg_temp.run_as('anon', null, format(
    'select count(*) from public.fetch_creator_recipes(%L, ''en'', 1, 1)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-2 paging limit and offset', v_res);

  -- AC-4: the credit links for a guest, through fetch_recipe_detail.
  v_res := pg_temp.run_as('anon', null, format(
    'select coalesce(creator_public_id, ''null'') from public.fetch_recipe_detail(%L, ''en'')', v_new));
  v_report := v_report || pg_temp.line(v_res = v_public_id, 'AC-4 fetch_recipe_detail carries creator_public_id', v_res);

  -- AC-11: a viewer who blocked the creator gets not found and a plain credit.
  insert into public.user_blocks (blocker_id, blocked_id) values (v_viewer, v_author);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_viewer, false), v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-11 blocked viewer gets not found', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_viewer, false), format(
    'select coalesce(creator_public_id, ''null'') from public.fetch_recipe_detail(%L, ''en'')', v_new));
  v_report := v_report || pg_temp.line(v_res = 'null', 'AC-11 blocked viewer credit is plain', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_viewer, false), format(
    'select count(*) from public.fetch_creator_recipes(%L, ''en'', 20, 0)', v_public_id));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-11 blocked viewer gets no list', v_res);
  delete from public.user_blocks where blocker_id = v_viewer;

  -- AC-3: hidden is not found for others; the owner still gets the row.
  update public.creator_pages set hidden = true where user_id = v_author;
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-3 hidden page is not found', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '1|%|t|hidden', 'AC-3 owner still opens a hidden page', v_res);
  update public.creator_pages set hidden = false where user_id = v_author;

  -- AC-12: a submission block is not found and the owner sees the status.
  update public.user_preferences set submissions_blocked_at = now() where user_id = v_author;
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-12 submission blocked page is not found', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '1|%|t|submissions_blocked', 'AC-12 owner status', v_res);
  update public.user_preferences set submissions_blocked_at = null where user_id = v_author;
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '1|%', 'AC-12 lifting the block restores the page', v_res);

  -- AC-3: no live recipe is not found; a restore brings it back, same id.
  update public.recipes set deleted_at = now() where id in (v_old, v_new);
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-3 no live recipe is not found', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '1|%|t|no_live_recipe', 'AC-3 owner status no_live_recipe', v_res);
  update public.recipes set deleted_at = null where id in (v_old, v_new);
  v_report := v_report || pg_temp.line(
    (select cp.public_id from public.creator_pages cp where cp.user_id = v_author) = v_public_id,
    'AC-8 restore keeps public_id', 'same id');

  -- AC-3, AC-9: a cleared name is not found even with screened_at set.
  update public.user_preferences set display_name = null where user_id = v_author;
  v_res := pg_temp.run_as('anon', null, v_page_sql);
  v_report := v_report || pg_temp.line(v_res like '0|%', 'AC-3 cleared name is not found', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), v_page_sql);
  v_report := v_report || pg_temp.line(
    v_res like '1||%|t|name_pending', 'AC-6 owner with no name gets a null name', v_res);
  update public.user_preferences set display_name = 'Qz Creator' where user_id = v_author;

  -- AC-3, AC-19: an unknown or malformed id is not found alike.
  v_res := pg_temp.run_as('anon', null, 'select count(*) from public.get_creator_page(''zzzzzzzzzz'')');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-3 unknown id is not found', v_res);
  v_res := pg_temp.run_as('anon', null, 'select count(*) from public.get_creator_page(''NOT-AN-ID'')');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-3 malformed id is not found', v_res);

  -- AC-19: no table grants, no helper grants.
  v_res := pg_temp.run_as('anon', null, 'select count(*) from public.creator_pages');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501%', 'AC-19 anon cannot select creator_pages', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), 'select count(*) from public.creator_pages');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501%', 'AC-19 owner cannot select creator_pages', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_author, false), format(
    'select public.creator_page_status(%L)', v_author));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501%', 'AC-19 status helper not callable', v_res);
  v_res := pg_temp.run_as('anon', null, format('select public.creator_page_visibility(%L)', v_author));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501%', 'AC-19 visibility helper not callable', v_res);

  -- AC-8: backfill shape (one row per live author, none for others).
  select count(*) into v_count
  from (
    select distinct r.submitted_by from public.recipes r
    where r.source = 'community' and r.submitted_by is not null and r.deleted_at is null
  ) a
  where not exists (select 1 from public.creator_pages cp where cp.user_id = a.submitted_by);
  v_report := v_report || pg_temp.line(v_count = 0, 'AC-8 every live author has a row', v_count::text);

  raise exception '%', case when v_report like '%FAIL%' then 'SOME FAILED' else 'ALL PASS' end || v_report;
end;
$check$;

rollback;
