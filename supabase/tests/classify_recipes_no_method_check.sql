-- Hand run database checks for spec 0090 (classify recipes with no method),
-- AC-1, AC-2, AC-8, AC-9. Paste into the Supabase SQL editor after applying
-- 20261209150000_classify_recipes_no_method.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded recipe and gear change is rolled back. The
-- exception message IS the report: a PASS/FAIL line per check. The admin is
-- the first existing user_preferences row with is_admin.
--
-- The last line is the AC-9 backfill check. It reads FAIL until the
-- --null-only run and the admin's manual picks leave no recipe Not set.
-- Spec: docs/specs/0090-classify-recipes-no-method.md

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

-- Runs a count query as p_role with the given JWT claims; -1 on an error.
create function pg_temp.count_as(p_role text, p_claims jsonb, p_sql text)
returns int
language plpgsql
as $$
declare
  v_n int;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute format('set local role %I', p_role);
  begin
    execute p_sql into v_n;
  exception when others then
    execute 'reset role';
    return -1;
  end;
  execute 'reset role';
  return v_n;
end;
$$;

create function pg_temp.claims(p_user uuid)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false);
$$;

-- Saves recipe p_recipe (null creates one named p_name) through
-- admin_upsert_recipe with the given method arguments, as p_user. Returns 'ok'
-- or the error message.
create function pg_temp.save(
  p_user uuid, p_recipe uuid, p_name text, p_set_method boolean, p_method text
)
returns text
language sql
as $$
  select pg_temp.try_as('authenticated', pg_temp.claims(p_user), format(
    $q$select public.admin_upsert_recipe(
      p_recipe_id => %L::uuid,
      p_name => %L,
      p_instructions => 'Pour it in.',
      p_glass => null,
      p_alcoholic_status => 'alcoholic',
      p_region => null,
      p_ingredients => '[{"name":"Gin","measure":"2 oz","sortOrder":0}]'::jsonb,
      p_tags => '[]'::jsonb,
      p_set_method => %L::boolean,
      p_method => %L
    )$q$,
    p_recipe, p_name, p_set_method, p_method));
$$;

create function pg_temp.state_of(p_recipe uuid)
returns text
language sql
as $$
  select coalesce(r.method, '<null>') || '/' || coalesce(r.method_source, '<null>')
  from public.recipes r
  where r.id = p_recipe;
$$;

-- Sets both method columns directly (as the table owner) and returns 'ok' or
-- the error message, to test the pairing rule on its own.
create function pg_temp.set_pair(p_recipe uuid, p_method text, p_source text)
returns text
language plpgsql
as $$
begin
  update public.recipes set method = p_method, method_source = p_source where id = p_recipe;
  return 'ok';
exception when others then
  return sqlerrm;
end;
$$;

do $check$
declare
  v_report text := '';
  v_admin uuid;
  v_recipe uuid;
  v_res text;
  v_n int;
begin
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  if v_admin is null then
    raise exception 'no admin user found; this check needs one';
  end if;

  -- Fixture: one admin recipe, created with a method.
  v_res := pg_temp.save(v_admin, null, 'Methodcheck Fixture', true, 'shake');
  select r.id into v_recipe from public.recipes r where r.name = 'Methodcheck Fixture';
  v_report := v_report || format(E'\n%s fixture saved with shake (%s, %s)',
    case when v_res = 'ok' and pg_temp.state_of(v_recipe) = 'shake/admin' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.state_of(v_recipe));

  -- AC-1: the four allowed states, then the two rejected ones.
  v_report := v_report || format(E'\n%s allowed: not set (null, null) (%s)',
    case when (select pg_temp.set_pair(v_recipe, null, null)) = 'ok' then 'PASS' else 'FAIL' end,
    pg_temp.state_of(v_recipe));
  v_report := v_report || format(E'\n%s allowed: no method (null, admin) (%s)',
    case when (select pg_temp.set_pair(v_recipe, null, 'admin')) = 'ok' then 'PASS' else 'FAIL' end,
    pg_temp.state_of(v_recipe));
  v_report := v_report || format(E'\n%s allowed: (stir, classifier) (%s)',
    case when (select pg_temp.set_pair(v_recipe, 'stir', 'classifier')) = 'ok' then 'PASS' else 'FAIL' end,
    pg_temp.state_of(v_recipe));
  v_report := v_report || format(E'\n%s allowed: (stir, admin) (%s)',
    case when (select pg_temp.set_pair(v_recipe, 'stir', 'admin')) = 'ok' then 'PASS' else 'FAIL' end,
    pg_temp.state_of(v_recipe));

  v_res := pg_temp.set_pair(v_recipe, null, 'classifier');
  v_report := v_report || format(E'\n%s rejected: (null, classifier) (%s)',
    case when v_res like '%recipes_method_source_pair_check%' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.set_pair(v_recipe, 'stir', null);
  v_report := v_report || format(E'\n%s rejected: (stir, null) (%s)',
    case when v_res like '%recipes_method_source_pair_check%' then 'PASS' else 'FAIL' end, v_res);

  -- AC-2: 'none' stores a null method with source admin.
  v_res := pg_temp.save(v_admin, v_recipe, 'Methodcheck Fixture', true, 'none');
  v_report := v_report || format(E'\n%s none stores null/admin (%s, %s)',
    case when v_res = 'ok' and pg_temp.state_of(v_recipe) = '<null>/admin' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.state_of(v_recipe));

  -- AC-8: a No method recipe needs no tool, and the gear filter keeps it for
  -- a user with only_my_gear on and no tools (the admin's gear, rolled back).
  v_report := v_report || format(E'\n%s required_tool_of(null) is null',
    case when public.required_tool_of(null) is null then 'PASS' else 'FAIL' end);
  insert into public.user_gear (user_id, tools, glass_families, only_my_gear)
  values (v_admin, '{}', null, true)
  on conflict (user_id) do update
  set tools = '{}', glass_families = null, only_my_gear = true;
  v_n := pg_temp.count_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select count(*)::int from public.search_recipes('Methodcheck Fixture', null, 20, 0, 'en', 'popular', false, true) sr
       where sr.id = %L::uuid and sr.missing_tools is null$q$, v_recipe));
  v_report := v_report || format(E'\n%s gear filter keeps a No method recipe with no tools (%s)',
    case when v_n = 1 then 'PASS' else 'FAIL' end, v_n);

  -- AC-2: a pick is trimmed and stored as admin.
  v_res := pg_temp.save(v_admin, v_recipe, 'Methodcheck Fixture', true, '  stir ');
  v_report := v_report || format(E'\n%s a trimmed method stores stir/admin (%s, %s)',
    case when v_res = 'ok' and pg_temp.state_of(v_recipe) = 'stir/admin' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.state_of(v_recipe));

  -- AC-2: a missing pick fails first, an unknown one fails with the list.
  v_res := pg_temp.save(v_admin, v_recipe, 'Methodcheck Fixture', true, null);
  v_report := v_report || format(E'\n%s null method with p_set_method raises choose a method (%s)',
    case when v_res = 'choose a method' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save(v_admin, v_recipe, 'Methodcheck Fixture', true, '   ');
  v_report := v_report || format(E'\n%s blank method raises choose a method (%s)',
    case when v_res = 'choose a method' then 'PASS' else 'FAIL' end, v_res);
  v_res := pg_temp.save(v_admin, v_recipe, 'Methodcheck Fixture', true, 'throw');
  v_report := v_report || format(E'\n%s unknown method raises the list (%s)',
    case when v_res = 'method must be one of shake, stir, build, blend, layer, none' then 'PASS' else 'FAIL' end,
    v_res);
  v_report := v_report || format(E'\n%s a failed save leaves the method as it was (%s)',
    case when pg_temp.state_of(v_recipe) = 'stir/admin' then 'PASS' else 'FAIL' end,
    pg_temp.state_of(v_recipe));

  -- AC-2, AC-3: p_set_method = false leaves a classifier pick alone.
  perform pg_temp.set_pair(v_recipe, 'build', 'classifier');
  v_res := pg_temp.save(v_admin, v_recipe, 'Methodcheck Fixture Renamed', false, null);
  v_report := v_report || format(E'\n%s p_set_method false keeps build/classifier (%s, %s)',
    case when v_res = 'ok' and pg_temp.state_of(v_recipe) = 'build/classifier' then 'PASS' else 'FAIL' end,
    v_res, pg_temp.state_of(v_recipe));

  -- AC-2: a non admin is refused before anything else.
  v_res := pg_temp.save(gen_random_uuid(), v_recipe, 'Methodcheck Fixture', true, 'none');
  v_report := v_report || format(E'\n%s non admin gets not authorized (%s)',
    case when v_res = 'not authorized' then 'PASS' else 'FAIL' end, v_res);

  -- AC-9: after the backfill and the admin's picks, nothing is Not set. The
  -- fixture is excluded (it is rolled back anyway).
  select count(*) into v_n
  from public.recipes r
  where r.deleted_at is null and r.method is null and r.method_source is null
    and r.id <> v_recipe;
  v_report := v_report || format(E'\n%s AC-9 published recipes still Not set: %s',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  raise exception 'spec 0090 checks (rolled back):%', v_report;
end;
$check$;

rollback;
