-- Hand run database checks for spec 0083 (save my recipe version), build
-- plan task 7 (AC-3, AC-4, AC-8, AC-13, AC-15 to AC-21).
-- Paste into the Supabase SQL editor after applying
-- 20261205130000_save_my_recipe_version.sql and
-- 20261205140000_recipe_version_submission_link.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, recipe, version, and submission is rolled
-- back (and every temporary change to a recipe is undone with it).
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>. Every statement run through
-- run_as reads one value with execute ... into, so each one returns a value.
-- Not covered here: two truly concurrent creates (one SQL editor session
-- cannot race itself); the per user advisory lock in save_recipe_version is
-- what serializes them, the same pattern as the made it log.
-- Spec: docs/specs/0083-save-my-recipe-version/index.md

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

-- The same, as the table owner (no role switch, so RLS and grants do not apply).
create function pg_temp.run_owner(p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  execute p_sql into v_out;
  return coalesce(v_out, 'ok');
exception when others then
  return 'ERR:' || sqlstate || ':' || sqlerrm;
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

-- One save_recipe_version call returning the saved id, as SQL text.
create function pg_temp.save_sql(
  p_id uuid, p_recipe uuid, p_name text, p_lines jsonb,
  p_origin text default 'recipe_page', p_expected timestamptz default null)
returns text
language sql
as $$
  select format(
    'select public.save_recipe_version(%L, %L, %L, %L, %L::jsonb, %L, %L) ->> %L',
    p_id, p_recipe, p_name, 'Shake with ice.', p_lines, p_origin, p_expected, 'id');
$$;

-- One save_recipe_submission call from a version, as SQL text.
create function pg_temp.submit_sql(p_id uuid, p_version uuid)
returns text
language sql
as $$
  select format(
    $q$select (select status from public.save_recipe_submission(%L, 'Versioncheck Sour',
         '[{"name":"Gin","measure":"2 oz"}]'::jsonb, 'Shake.', null, 'alcoholic',
         null, null, 'en', 'Sam', %L))$q$,
    p_id, p_version);
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();   -- signed in owner
  v_b uuid := gen_random_uuid();   -- another user (guest)
  v_admin uuid;
  v_orig uuid := gen_random_uuid();  -- temporary original, hard deleted below
  v_comm uuid := gen_random_uuid();  -- temporary community recipe (the approved riff)
  v_cat uuid;                        -- a live catalog recipe
  v_v1 uuid := gen_random_uuid();
  v_v2 uuid := gen_random_uuid();
  v_vb uuid := gen_random_uuid();
  v_s1 uuid := gen_random_uuid();
  v_s2 uuid := gen_random_uuid();
  v_s3 uuid := gen_random_uuid();
  v_s4 uuid := gen_random_uuid();
  v_line jsonb := '[{"ingredient_id":null,"name":"Gin","measure":"2 oz","amount_value":2,"amount_max_value":null,"amount_unit":"oz"}]';
  v_updated timestamptz;
  v_res text;
  i int;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  insert into public.recipes (id, name, instructions, source_id, source, alcoholic_status)
  values
    (v_orig, 'Versioncheck Original', 'Stir.', 'versioncheck-' || v_orig, 'admin', 'alcoholic'),
    (v_comm, 'Versioncheck Riff', 'Stir.', 'versioncheck-' || v_comm, 'community', 'alcoholic');

  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  select r.id into v_cat from public.recipes r
  where r.deleted_at is null and r.source = 'catalog' order by r.id limit 1;

  -- AC-3, AC-4: create, user_id from the session, the original's name stored.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(v_v1, v_orig, 'Less syrup', v_line));
  v_report := v_report || pg_temp.line(v_res = v_v1::text, 'AC-4 create', v_res);
  v_report := v_report || pg_temp.line(
    (select user_id = v_a and original_name = 'Versioncheck Original' and original_fingerprint is not null
     from public.recipe_versions where id = v_v1),
    'AC-4 owner, stored name, fingerprint', 'row');

  -- AC-4: a retried create returns the stored row and writes nothing.
  select updated_at into v_updated from public.recipe_versions where id = v_v1;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(v_v1, v_orig, 'Changed on retry', v_line));
  v_report := v_report || pg_temp.line(
    v_res = v_v1::text
      and (select name = 'Less syrup' and updated_at = v_updated from public.recipe_versions where id = v_v1)
      and (select count(*) from public.recipe_versions where user_id = v_a) = 1,
    'AC-4 retried create is a no op', v_res);

  -- AC-21: no direct table writes.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.recipe_versions (recipe_id, original_name, name, instructions, origin)
              values (%L, 'x', 'x', 'x', 'recipe_page') returning 'ok'$q$, v_orig));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-21 direct insert refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$update public.recipe_versions set name = 'x' where id = %L returning 'ok'$q$, v_v1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-21 direct update refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.recipe_version_ingredients (version_id, sort_order, name)
              values (%L, 5, 'Lime') returning 'ok'$q$, v_v1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-21 direct line insert refused', v_res);
  v_res := pg_temp.run_as('anon', null, pg_temp.save_sql(gen_random_uuid(), v_orig, 'Anon', v_line));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-21 anon cannot call save', v_res);

  -- AC-3, AC-21: limits checked in the database.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, '   ', v_line));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_name%', 'AC-3 blank name', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, repeat('x', 101), v_line));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_name%', 'AC-3 101 character name', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Many', (
      select jsonb_agg(v_line -> 0) from generate_series(1, 21))));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_lines%', 'AC-3 21 lines', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Empty', '[]'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_lines%', 'AC-3 no lines', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Unit', jsonb_set(v_line, '{0,amount_unit}', '"bucket"')));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_line%', 'AC-21 unknown unit', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Zero', jsonb_set(v_line, '{0,amount_value}', '0')));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_line%', 'AC-21 amount 0', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Range', jsonb_set(v_line, '{0,amount_max_value}', '1')));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_line%', 'AC-21 max below value', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Origin', v_line, 'party'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_origin%', 'AC-21 unknown origin', v_res);

  -- AC-19: another user sees nothing and changes nothing.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$select (select count(*) from public.recipe_versions)::text || '|'
              || (select count(*) from public.recipe_version_ingredients) || '|'
              || (select count(*) from public.fetch_recipe_versions(%L, 'en', false)) || '|'
              || (select count(*) from public.fetch_recipe_version(%L, 'en', false)) || '|'
              || (select count(*) from public.fetch_my_recipe_versions('en', false))$q$, v_orig, v_v1));
  v_report := v_report || pg_temp.line(v_res = '0|0|0|0|0', 'AC-19 other user reads nothing', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$with d as (delete from public.recipe_versions where id = %L returning 1),
              l as (delete from public.recipe_version_ingredients where version_id = %L returning 1)
              select (select count(*) from d) || '|' || (select count(*) from l)$q$, v_v1, v_v1));
  v_report := v_report || pg_temp.line(v_res = '0|0', 'AC-19 other user deletes nothing', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    pg_temp.save_sql(v_v1, v_orig, 'Hijack', v_line, 'recipe_page', v_updated));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-19 other user cannot save over it', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('select public.acknowledge_recipe_version_original(%L)::text', v_v1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-19 other user cannot Dismiss', v_res);
  if v_admin is not null then
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin, false),
      $q$select (select count(*) from public.recipe_versions where user_id <> auth.uid())::text$q$);
    v_report := v_report || pg_temp.line(v_res = '0', 'AC-19 admin reads no one else''s versions', v_res);
  else
    v_report := v_report || pg_temp.line(false, 'AC-19 admin check', 'no admin user found');
  end if;

  -- AC-18: a stale save fails; the loaded updated_at succeeds.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(v_v1, v_orig, 'Stale', v_line, 'recipe_page', v_updated - interval '1 second'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:stale%', 'AC-18 stale save rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(v_v1, v_orig, 'Less syrup, more lime', v_line || v_line, 'recipe_page', v_updated));
  v_report := v_report || pg_temp.line(
    v_res = v_v1::text
      and (select count(*) from public.recipe_version_ingredients where version_id = v_v1) = 2,
    'AC-5 update replaces the lines', v_res);

  -- AC-8: fingerprint stable, a change shows the notice, Dismiss keeps updated_at.
  v_report := v_report || pg_temp.line(
    public.recipe_content_fingerprint(v_orig) = public.recipe_content_fingerprint(v_orig)
      and public.recipe_content_fingerprint(v_orig) =
        (select original_fingerprint from public.recipe_versions where id = v_v1),
    'AC-8 fingerprint stable', 'md5');
  update public.recipes set instructions = 'Stir, then strain.' where id = v_orig;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select original_changed::text from public.fetch_recipe_versions(%L, 'en', false)$q$, v_orig));
  v_report := v_report || pg_temp.line(v_res = 'true', 'AC-8 changed original shows the notice', v_res);
  select updated_at into v_updated from public.recipe_versions where id = v_v1;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select public.acknowledge_recipe_version_original(%L) ->> 'original_fingerprint_set'$q$, v_v1));
  v_report := v_report || pg_temp.line(
    v_res = 'true' and (select updated_at = v_updated from public.recipe_versions where id = v_v1),
    'AC-8 Dismiss leaves updated_at', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select original_changed::text from public.fetch_recipe_versions(%L, 'en', false)$q$, v_orig));
  v_report := v_report || pg_temp.line(v_res = 'false', 'AC-8 notice gone after Dismiss', v_res);
  update public.recipes set deleted_at = now() where id = v_orig;
  v_report := v_report || pg_temp.line(public.recipe_content_fingerprint(v_orig) is null,
    'AC-8 hidden original has no fingerprint', 'null');
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select (select count(*) from public.fetch_recipe_versions(%L, 'en', false))::text || '|'
              || (select original_visible::text from public.fetch_recipe_version(%L, 'en', false))$q$,
      v_orig, v_v1));
  update public.recipes set deleted_at = null where id = v_orig;
  v_report := v_report || pg_temp.line(v_res = '0|false', 'AC-9 hidden original: no switcher, standalone only', v_res);

  -- AC-13: a version with a free text line is never mocktail safe.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$select (select count(*) from public.fetch_my_recipe_versions('en', true))::text$q$);
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-13 mocktails only hides free text versions', v_res);

  -- AC-13: mocktail_safe_recipes unchanged by the shared rule.
  v_report := v_report || pg_temp.line(
    not exists (
      (select id from public.mocktail_safe_recipes)
      except
      select r.id from public.recipes r
      where r.deleted_at is null and r.alcoholic_status = 'non_alcoholic'
        and not exists (
          select 1 from public.recipe_ingredients ri
          join public.ingredients i on i.id = ri.ingredient_id
          where ri.recipe_id = r.id and public.is_alcoholic_category(i.category)))
    and not exists (
      select r.id from public.recipes r
      where r.deleted_at is null and r.alcoholic_status = 'non_alcoholic'
        and not exists (
          select 1 from public.recipe_ingredients ri
          join public.ingredients i on i.id = ri.ingredient_id
          where ri.recipe_id = r.id and public.is_alcoholic_category(i.category))
      except
      select id from public.mocktail_safe_recipes),
    'AC-13 mocktail_safe_recipes matches the spec 0063 rule', (select count(*)::text from public.mocktail_safe_recipes));

  -- AC-4: five per recipe, then 100 in all.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(v_v2, v_orig, 'Second', v_line));
  for i in 1..3 loop
    perform pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
      pg_temp.save_sql(gen_random_uuid(), v_orig, 'More ' || i, v_line));
  end loop;
  v_report := v_report || pg_temp.line(
    (select count(*) from public.recipe_versions where user_id = v_a and recipe_id = v_orig) = 5,
    'setup 5 versions of one recipe', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_orig, 'Sixth', v_line));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:recipe_cap%', 'AC-4 sixth version of a recipe', v_res);
  insert into public.recipe_versions (user_id, recipe_id, original_name, name, instructions, origin)
  select v_a, null, 'Filler', 'Filler ' || g, 'Stir.', 'recipe_page' from generate_series(1, 95) g;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    pg_temp.save_sql(gen_random_uuid(), v_cat, 'Hundred and first', v_line));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:total_cap%', 'AC-4 101st version in all', v_res);
  delete from public.recipe_versions where user_id = v_a and original_name = 'Filler';

  -- AC-15, AC-16, AC-21: submission links, version check, one pending per version.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    pg_temp.save_sql(v_vb, v_cat, 'Guest version', v_line));
  v_report := v_report || pg_temp.line(v_res = v_vb::text, 'setup guest version', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false), pg_temp.submit_sql(v_s1, v_v1));
  v_report := v_report || pg_temp.line(
    v_res = 'pending'
      and (select source_version_id = v_v1 and based_on_recipe_id = v_orig
           from public.recipe_submissions where id = v_s1),
    'AC-15 submission records the version and its original', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false), pg_temp.submit_sql(v_s2, v_vb));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_version%', 'AC-15 another user''s version refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false), pg_temp.submit_sql(v_s2, v_v1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:version_pending%', 'AC-16 second pending on create', v_res);
  update public.recipe_submissions set status = 'rejected', rejection_reason = 'Too sweet' where id = v_s1;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false), pg_temp.submit_sql(v_s3, v_v1));
  v_report := v_report || pg_temp.line(v_res = 'pending', 'AC-16 new submission after a rejection', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false), pg_temp.submit_sql(v_s1, null));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:version_pending%', 'AC-16 second pending on edit', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select (select submission ->> 'status' from public.fetch_recipe_version(%L, 'en', false))$q$, v_v1));
  v_report := v_report || pg_temp.line(v_res = 'pending', 'AC-16 version shows its newest submission', v_res);

  -- AC-21: links never change, except to null.
  v_res := pg_temp.run_owner(format(
    $q$update public.recipe_submissions set source_version_id = %L where id = %L returning 'ok'$q$, v_v2, v_s3));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:immutable_link%', 'AC-21 source_version_id fixed', v_res);
  v_res := pg_temp.run_owner(format(
    $q$update public.recipe_submissions set based_on_recipe_id = %L where id = %L returning 'ok'$q$, v_cat, v_s3));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:immutable_link%', 'AC-21 based_on_recipe_id fixed', v_res);

  -- AC-17: approval copies the original onto the community recipe.
  v_res := pg_temp.run_owner(format(
    $q$update public.recipe_submissions set status = 'approved', approved_recipe_id = %L, reviewed_at = now()
       where id = %L returning 'ok'$q$, v_comm, v_s3));
  v_report := v_report || pg_temp.line(
    v_res = 'ok' and (select based_on_recipe_id = v_orig from public.recipes where id = v_comm),
    'AC-17 approval sets based_on_recipe_id', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$select based_on ->> 'id' from public.fetch_recipe_detail(%L, 'en')$q$, v_comm));
  v_report := v_report || pg_temp.line(v_res = v_orig::text, 'AC-17 detail shows the riff credit', v_res);
  update public.recipes set deleted_at = now() where id = v_orig;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$select coalesce((select based_on::text from public.fetch_recipe_detail(%L, 'en')), 'null')$q$, v_comm));
  update public.recipes set deleted_at = null where id = v_orig;
  v_report := v_report || pg_temp.line(v_res = 'null', 'AC-17 hidden original: no riff credit', v_res);
  v_res := pg_temp.run_owner(format(
    $q$update public.recipes set based_on_recipe_id = %L where id = %L returning 'ok'$q$, v_orig, v_cat));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-21 only community recipes get a credit', v_res);

  -- AC-21: a version's original never changes; a hard delete still works.
  v_res := pg_temp.run_owner(format(
    $q$update public.recipe_versions set recipe_id = %L where id = %L returning 'ok'$q$, v_cat, v_v1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:recipe_immutable%', 'AC-21 recipe_id fixed', v_res);
  v_res := pg_temp.run_owner(format($q$delete from public.recipes where id = %L returning 'ok'$q$, v_orig));
  v_report := v_report || pg_temp.line(
    v_res = 'ok'
      and (select recipe_id is null from public.recipe_versions where id = v_v1)
      and (select based_on_recipe_id is null from public.recipe_submissions where id = v_s3)
      and (select based_on_recipe_id is null from public.recipes where id = v_comm),
    'AC-21 hard deleted original empties every link', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select (select count(*) from public.fetch_my_recipe_versions('en', false))::text || '|'
              || (select original_visible::text from public.fetch_recipe_version(%L, 'en', false))$q$, v_v1));
  v_report := v_report || pg_temp.line(v_res = '5|false', 'AC-9 version kept after its original is gone', v_res);

  -- AC-20: account delete removes every version and line.
  delete from auth.users where id = v_a;
  v_report := v_report || pg_temp.line(
    (select count(*) from public.recipe_versions where user_id = v_a) = 0
      and (select count(*) from public.recipe_version_ingredients where version_id in (v_v1, v_v2)) = 0,
    'AC-20 account delete removes versions and lines', 'cascade');

  raise exception 'recipe_versions_check report:%', v_report;
end;
$check$;

rollback;
