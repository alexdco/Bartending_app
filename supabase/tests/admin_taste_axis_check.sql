-- Hand run database checks for spec 0081 (taste based discovery), build task
-- 7: the admin axis picker (AC-20). Paste into the Supabase SQL editor after
-- applying 20261204160000_admin_taste_axis.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, tag, submission, and recipe is rolled
-- back. The exception message IS the report: a PASS/FAIL line per check.
-- The admin is the first existing user_preferences row with is_admin; one
-- throwaway author is created for the approval path.
-- Spec: docs/specs/0081-taste-based-discovery/index.md

begin;

-- Runs p_sql as p_role with the given JWT claims and returns 'ok' or the error
-- message.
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

-- Saves a new admin recipe with the given flavor profile (a jsonb literal)
-- and returns 'ok' or the error message.
create function pg_temp.save_flavors(p_admin uuid, p_name text, p_flavors text)
returns text
language sql
as $$
  select pg_temp.try_as('authenticated', pg_temp.claims(p_admin), format(
    $q$select public.admin_upsert_recipe(null, %L, 'Stir.', null, 'alcoholic', null, '[{"name":"Gin","measure":"2 oz","sortOrder":0}]'::jsonb, '[]'::jsonb, %s)$q$,
    p_name, p_flavors));
$$;

create function pg_temp.axis_of(p_name text)
returns text
language sql
as $$
  select coalesce(t.taste_axis, '<null>') || '/' || t.kind
  from public.tags t
  where t.normalized_name = lower(btrim(p_name));
$$;

do $check$
declare
  v_report text := '';
  v_admin uuid;
  v_author uuid := gen_random_uuid();
  v_sub uuid := gen_random_uuid();
  v_recipe uuid := gen_random_uuid();
  v_updated timestamptz;
  v_tart_axis text;
  v_res text;
  v_n int;
begin
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  if v_admin is null then
    raise exception 'no admin user found; this check needs one';
  end if;

  -- Fixtures: an unmapped taste tag and a catalog tag, both new names.
  insert into public.tags (name, kind) values ('Axischeck Unmapped', 'taste');
  insert into public.tags (name, kind) values ('Axischeck Catalog', 'catalog');
  select t.taste_axis into v_tart_axis from public.tags t where t.normalized_name = 'tart';

  -- One overload each, and anon cannot execute any of them.
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('_upsert_recipe_core', 'admin_upsert_recipe', 'admin_approve_recipe_submission');
  v_report := v_report || format(E'\n%s exactly one version of each flavor function (%s)',
    case when v_n = 3 then 'PASS' else 'FAIL' end, v_n);
  v_report := v_report || format(E'\n%s anon cannot execute any flavor function',
    case when not has_function_privilege('anon',
      'public._upsert_recipe_core(text, text, uuid, uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint)', 'execute')
      and not has_function_privilege('anon',
      'public.admin_upsert_recipe(uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint)', 'execute')
      and not has_function_privilege('anon',
      'public.admin_approve_recipe_submission(uuid, timestamptz, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint, text, text)', 'execute')
    then 'PASS' else 'FAIL' end);
  v_report := v_report || format(E'\n%s authenticated cannot execute _upsert_recipe_core',
    case when not has_function_privilege('authenticated',
      'public._upsert_recipe_core(text, text, uuid, uuid, uuid, text, text, text, text, text, jsonb, jsonb, jsonb, boolean, text, boolean, smallint)', 'execute')
    then 'PASS' else 'FAIL' end);

  -- A new name with an axis stores it; a new name with none stores null.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck One',
    $j$'[{"name":" Axischeck Zingy ","axis":"sour"},{"name":"Axischeck Plain","axis":null}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s new name with an axis stores it (%s, %s)',
    case when v_res = 'ok' and pg_temp.axis_of('Axischeck Zingy') = 'sour/taste' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.axis_of('Axischeck Zingy'));
  v_report := v_report || format(E'\n%s new name with no axis stores null (%s)',
    case when pg_temp.axis_of('Axischeck Plain') = '<null>/taste' then 'PASS' else 'FAIL' end,
    pg_temp.axis_of('Axischeck Plain'));

  -- The recipe got both flavors.
  select count(*) into v_n
  from public.recipes r
  join public.recipe_tags rt on rt.recipe_id = r.id
  join public.tags t on t.id = rt.tag_id and t.kind = 'taste'
  where r.name = 'Axischeck One' and r.flavor_profile_locked;
  v_report := v_report || format(E'\n%s the saved recipe holds both flavors, locked (%s)',
    case when v_n = 2 then 'PASS' else 'FAIL' end, v_n);

  -- An existing taste tag keeps its axis: tart (mapped) sent as sweet, and
  -- an unmapped taste tag sent with an axis.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Two',
    $j$'[{"name":"Tart","axis":"sweet"},{"name":"axischeck unmapped","axis":"bitter"}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s existing taste tag tart keeps its axis (%s, %s, was %s)',
    case when v_res = 'ok' and pg_temp.axis_of('tart') = coalesce(v_tart_axis, '<null>') || '/taste'
      then 'PASS' else 'FAIL' end,
    v_res, pg_temp.axis_of('tart'), coalesce(v_tart_axis, '<null>'));
  v_report := v_report || format(E'\n%s existing unmapped taste tag stays null (%s)',
    case when pg_temp.axis_of('Axischeck Unmapped') = '<null>/taste' then 'PASS' else 'FAIL' end,
    pg_temp.axis_of('Axischeck Unmapped'));

  -- A catalog tag sent as a flavor with an axis is promoted and takes it.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Three',
    $j$'[{"name":"Axischeck Catalog","axis":"fruity"}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s catalog tag promoted to taste takes the axis (%s, %s)',
    case when v_res = 'ok' and pg_temp.axis_of('Axischeck Catalog') = 'fruity/taste' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.axis_of('Axischeck Catalog'));

  -- A bad axis raises invalid taste axis and writes nothing, even on a blank name.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad',
    $j$'[{"name":"Axischeck Salty","axis":"salty"}]'::jsonb$j$);
  select count(*) into v_n from public.recipes r where r.name = 'Axischeck Bad';
  v_report := v_report || format(E'\n%s axis salty raises invalid taste axis, no recipe, no tag (%s)',
    case when v_res = 'invalid taste axis: salty' and v_n = 0 and pg_temp.axis_of('Axischeck Salty') is null
      then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad',
    $j$'[{"name":"  ","axis":"salty"}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s axis salty on a blank name still raises invalid taste axis (%s)',
    case when v_res = 'invalid taste axis: salty' then 'PASS' else 'FAIL' end, v_res);

  -- An empty axis saves as null; a missing axis too.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Four',
    $j$'[{"name":"Axischeck Empty","axis":""},{"name":"Axischeck Missing"}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s axis empty string and missing axis save as null (%s, %s, %s)',
    case when v_res = 'ok' and pg_temp.axis_of('Axischeck Empty') = '<null>/taste'
      and pg_temp.axis_of('Axischeck Missing') = '<null>/taste' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.axis_of('Axischeck Empty'), pg_temp.axis_of('Axischeck Missing'));

  -- Shape errors raise invalid flavor entry.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad', $j$'{"name":"Axischeck Obj"}'::jsonb$j$);
  v_report := v_report || format(E'\n%s a jsonb object instead of an array raises invalid flavor entry (%s)',
    case when v_res = 'invalid flavor entry' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad', $j$'null'::jsonb$j$);
  v_report := v_report || format(E'\n%s JSON null instead of an array raises invalid flavor entry (%s)',
    case when v_res = 'invalid flavor entry' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad', $j$'[{"name":5}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s an element with a non string name raises invalid flavor entry (%s)',
    case when v_res = 'invalid flavor entry' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad', $j$'[42]'::jsonb$j$);
  v_report := v_report || format(E'\n%s a number element raises invalid flavor entry (%s)',
    case when v_res = 'invalid flavor entry' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Bad', format('%L::jsonb', jsonb_build_array(repeat('x', 51))));
  v_report := v_report || format(E'\n%s a 51 character flavor keeps the length message (%s)',
    case when v_res like 'flavor must be 50 characters or fewer:%' then 'PASS' else 'FAIL' end, v_res);
  select count(*) into v_n from public.recipes r where r.name = 'Axischeck Bad';
  v_report := v_report || format(E'\n%s no failed save wrote a recipe (%s)',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  -- A bare string element still saves, with no axis.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Five', $j$'["Axischeck Bare"]'::jsonb$j$);
  v_report := v_report || format(E'\n%s a bare string element still saves with no axis (%s, %s)',
    case when v_res = 'ok' and pg_temp.axis_of('Axischeck Bare') = '<null>/taste' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.axis_of('Axischeck Bare'));

  -- Two entries for one new name in one save: the first axis wins.
  v_res := pg_temp.save_flavors(v_admin, 'Axischeck Six',
    $j$'[{"name":"Axischeck Twice","axis":"spicy"},{"name":"axischeck twice","axis":"creamy"}]'::jsonb$j$);
  v_report := v_report || format(E'\n%s a repeated name in one save keeps the first axis (%s, %s)',
    case when v_res = 'ok' and pg_temp.axis_of('Axischeck Twice') = 'spicy/taste' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.axis_of('Axischeck Twice'));

  -- null still leaves an existing recipe's flavor profile unchanged.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_upsert_recipe(%L, 'Axischeck One', 'Stir well.', null, 'alcoholic', null, '[{"name":"Gin","measure":"2 oz","sortOrder":0}]'::jsonb, '[]'::jsonb, null)$q$,
    (select r.id from public.recipes r where r.name = 'Axischeck One')));
  select count(*) into v_n
  from public.recipes r
  join public.recipe_tags rt on rt.recipe_id = r.id
  join public.tags t on t.id = rt.tag_id and t.kind = 'taste'
  where r.name = 'Axischeck One';
  v_report := v_report || format(E'\n%s null flavor profile leaves the recipe''s flavors as they are (%s, %s)',
    case when v_res = 'ok' and v_n = 2 then 'PASS' else 'FAIL' end, v_res, v_n);

  -- Non admins are still refused.
  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.admin_upsert_recipe(null, 'x', 'x', null, 'alcoholic', null, '[{"name":"Gin"}]', '[]', '[{"name":"Axischeck Nope","axis":"sour"}]'::jsonb)$q$));
  v_report := v_report || format(E'\n%s non admin upsert still gets not authorized (%s)',
    case when v_res = 'not authorized' and pg_temp.axis_of('Axischeck Nope') is null then 'PASS' else 'FAIL' end, v_res);

  -- Approval stores the axis the same way.
  insert into auth.users (id, aud, role, email, is_anonymous, created_at, updated_at)
  values (v_author, 'authenticated', 'authenticated', 'axis-check-author@example.invalid', false, now(), now());
  insert into public.user_preferences (user_id) values (v_author)
  on conflict (user_id) do nothing;

  v_res := pg_temp.try_as('authenticated', pg_temp.claims(v_author), format(
    $q$select public.save_recipe_submission(%L, 'Axischeck Sour', '[{"name":"Gin","measure":"2 oz"}]'::jsonb, 'Shake.', null, 'alcoholic', null, null, 'en', 'Sam')$q$,
    v_sub));
  select s.updated_at into v_updated from public.recipe_submissions s where s.id = v_sub;
  v_res := v_res || ' / ' || pg_temp.try_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_approve_recipe_submission(%L, %L::timestamptz, %L, 'Axischeck Sour', 'Shake.', null, 'alcoholic', null, '[{"name":"Gin","measure":"2 oz","sortOrder":0}]'::jsonb, '[]'::jsonb, '[{"name":"Axischeck Approved","axis":"refreshing"}]'::jsonb)$q$,
    v_sub, v_updated, v_recipe));
  select count(*) into v_n
  from public.recipe_tags rt
  join public.tags t on t.id = rt.tag_id
  where rt.recipe_id = v_recipe and t.normalized_name = 'axischeck approved';
  v_report := v_report || format(E'\n%s approval stores the picked axis on the new tag (%s, %s)',
    case when v_res = 'ok / ok' and v_n = 1 and pg_temp.axis_of('Axischeck Approved') = 'refreshing/taste'
      then 'PASS' else 'FAIL' end, v_res, pg_temp.axis_of('Axischeck Approved'));

  raise exception E'admin taste axis check report (rolled back):%', v_report;
end;
$check$;

rollback;
