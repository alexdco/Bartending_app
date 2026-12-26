-- Hand run database checks for spec 0094 (strainer and muddler as gear),
-- build plan step 6: pairing, admin writes and guard, ownership, chip order,
-- no substitution, unclassified and unset rows, a row counted once in
-- hidden_by_gear, and mocktails mode (AC-1, AC-4, AC-6, AC-9).
-- Paste into the Supabase SQL editor after migrations A, B, and C
-- (20261214150000, 20261226120000, 20261226130000).
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, recipe, pantry, and gear row is rolled
-- back. The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
--
-- Not covered here: the classifier never overwriting an admin value (AC-2),
-- which lives in TypeScript and is covered by its vitest suite.
-- Spec: docs/specs/0094-strainer-muddler-gear/index.md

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
  -- EXECUTE ... INTO fails on a write with no RETURNING, and the exception
  -- block then rolls the write back. So give such writes a RETURNING.
  if p_sql ~* '^\s*(insert|update|delete)\M' and p_sql !~* '\mreturning\M' then
    p_sql := p_sql || ' returning 1';
  end if;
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

create function pg_temp.claims(p_user uuid)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false);
$$;

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, coalesce(p_detail, '<null>'));
$$;

-- Saves recipe p_recipe (null creates one named p_name) through
-- admin_upsert_recipe as p_user, with the method set and the given extra
-- tools arguments. Returns the recipe id, or ERR:...
create function pg_temp.save(
  p_user uuid, p_recipe uuid, p_name text, p_method text, p_set_extra boolean, p_extra text[]
)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user), format(
    $q$select public.admin_upsert_recipe(
      p_recipe_id => %L::uuid,
      p_name => %L,
      p_instructions => 'Mix it.',
      p_glass => null,
      p_alcoholic_status => 'alcoholic',
      p_region => null,
      p_ingredients => '[{"name":"Gin","measure":"2 oz","sortOrder":0}]'::jsonb,
      p_tags => '[]'::jsonb,
      p_set_method => true,
      p_method => %L,
      p_set_extra_tools => %L::boolean,
      p_extra_tools => %L::text[]
    )::text$q$,
    p_recipe, p_name, p_method, p_set_extra, p_extra));
$$;

create function pg_temp.state_of(p_recipe uuid)
returns text
language sql
as $$
  select coalesce(r.extra_tools::text, '<null>') || '/' || coalesce(r.extra_tools_source, '<null>')
  from public.recipes r
  where r.id = p_recipe;
$$;

-- Sets one column pair directly (as the table owner), 'ok' or the error.
create function pg_temp.set_pair(p_recipe uuid, p_tools text[], p_source text)
returns text
language plpgsql
as $$
begin
  update public.recipes set extra_tools = p_tools, extra_tools_source = p_source where id = p_recipe;
  return 'ok';
exception when others then
  return sqlerrm;
end;
$$;

create function pg_temp.set_gear(p_user uuid, p_tools text[], p_only boolean)
returns void
language sql
as $$
  insert into public.user_gear (user_id, tools, glass_families, only_my_gear)
  values (p_user, p_tools, null, p_only)
  on conflict (user_id) do update
    set tools = excluded.tools, glass_families = null, only_my_gear = excluded.only_my_gear;
$$;

-- One recipe's missing_tools in a gear search as p_user, or 'absent'.
create function pg_temp.search_tools(p_user uuid, p_query text, p_recipe uuid)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user), format(
    $q$select coalesce((select coalesce(s.missing_tools::text, '<null>')
       from public.search_recipes(%L, null, 50, 0, 'en', 'popular', false, true) s
       where s.id = %L::uuid), 'absent')$q$,
    p_query, p_recipe));
$$;

-- The same for match_recipes_to_pantry.
create function pg_temp.match_tools(p_user uuid, p_recipe uuid)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user), format(
    $q$select coalesce((select coalesce(m.missing_tools::text, '<null>')
       from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) m
       where m.id = %L::uuid), 'absent')$q$,
    p_recipe));
$$;

-- What missing_tools must be for a recipe and a tools set (AC-5, AC-6): the
-- method tool unless owned (a shaker covers a mixing glass), then strainer,
-- then muddler, each unless owned; null when empty or when tools is null.
create function pg_temp.expected_tools(p_method text, p_extra text[], p_tools text[])
returns text[]
language sql
as $$
  select case when p_tools is null then null else nullif(array_remove(array[
    case
      when public.required_tool_of(p_method) is null then null
      when public.required_tool_of(p_method) = any (p_tools) then null
      when public.required_tool_of(p_method) = 'mixing_glass' and 'shaker' = any (p_tools) then null
      else public.required_tool_of(p_method)
    end,
    case when 'strainer' = any (coalesce(p_extra, '{}')) and not ('strainer' = any (p_tools)) then 'strainer' end,
    case when 'muddler' = any (coalesce(p_extra, '{}')) and not ('muddler' = any (p_tools)) then 'muddler' end
  ], null), '{}'::text[]) end;
$$;

-- Judges rows a list function returned (as JSON, so the rule runs as the
-- owner, never as the impersonated role): "bad,with chips,rows", where bad
-- counts rows whose missing_tools breaks the rule for p_tools, or that are
-- not mocktail safe when p_mocktails.
create function pg_temp.judge(p_rows text, p_tools text[], p_mocktails boolean)
returns text
language sql
as $$
  with rows as (
    select (e ->> 'id')::uuid as id,
           case when jsonb_typeof(e -> 't') = 'array'
                then array(select jsonb_array_elements_text(e -> 't')) end as tools
    from jsonb_array_elements(p_rows::jsonb) e
  )
  select count(*) filter (
           where x.tools is distinct from pg_temp.expected_tools(r.method, r.extra_tools, p_tools)
              or (p_mocktails and x.id not in (select ms.id from public.mocktail_safe_recipes ms))
         )::text
         || ',' || count(*) filter (where x.tools is not null)::text
         || ',' || count(*)::text
  from rows x join public.recipes r on r.id = x.id;
$$;

-- A list call's rows as JSON for pg_temp.judge.
create function pg_temp.rows_sql(p_call text)
returns text
language sql
as $$
  select format(
    $q$select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 't', x.missing_tools)), '[]'::jsonb)::text from %s x$q$,
    p_call);
$$;

do $check$
declare
  v_report text := '';
  v_admin uuid := gen_random_uuid();
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_shaken uuid;
  v_stirred uuid;
  v_built uuid;
  v_res text;
  v_res2 text;
  v_off int;
  v_on int;
  v_hidden int;
  v_missing int;
  v_bad int;
  v_page int;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_admin, 'authenticated', 'authenticated', false, now(), now()),
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', false, now(), now());
  insert into public.user_preferences (user_id, is_admin) values (v_admin, true)
  on conflict (user_id) do update set is_admin = true;

  -- Fixtures, through the admin function (AC-4). The shaken one is sent out
  -- of order with a duplicate; the built one is created without setting.
  v_res := pg_temp.save(v_admin, null, 'Gearcheck Shaken', 'shake', true, array['muddler', 'strainer', 'muddler']);
  v_shaken := case when v_res like 'ERR:%' then null else v_res::uuid end;
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_shaken) = '{strainer,muddler}/admin',
    'AC-4 create stores the pick deduplicated, in order, as admin', coalesce(pg_temp.state_of(v_shaken), v_res));

  v_res := pg_temp.save(v_admin, null, 'Gearcheck Stirred', 'stir', true, array['strainer']);
  v_stirred := case when v_res like 'ERR:%' then null else v_res::uuid end;
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_stirred) = '{strainer}/admin',
    'AC-4 create with strainer', coalesce(pg_temp.state_of(v_stirred), v_res));

  v_res := pg_temp.save(v_admin, null, 'Gearcheck Built', 'build', false, null);
  v_built := case when v_res like 'ERR:%' then null else v_res::uuid end;
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_built) = '<null>/<null>',
    'AC-4 create without setting leaves the tools unclassified', coalesce(pg_temp.state_of(v_built), v_res));

  if v_shaken is null or v_stirred is null or v_built is null then
    raise exception 'strainer_muddler_gear_check report (fixtures failed, stopping):%', v_report;
  end if;

  -- AC-1: the pairing, subset, and source checks.
  v_report := v_report || pg_temp.line(pg_temp.set_pair(v_built, '{}', 'classifier') = 'ok',
    'AC-1 allowed: {} with classifier', pg_temp.state_of(v_built));
  v_report := v_report || pg_temp.line(pg_temp.set_pair(v_built, null, null) = 'ok',
    'AC-1 allowed: null with null', pg_temp.state_of(v_built));
  v_res := pg_temp.set_pair(v_built, '{strainer}', null);
  v_report := v_report || pg_temp.line(v_res like '%recipes_extra_tools_pairing_check%', 'AC-1 rejected: {strainer} with no source', v_res);
  v_res := pg_temp.set_pair(v_built, null, 'admin');
  v_report := v_report || pg_temp.line(v_res like '%recipes_extra_tools_pairing_check%', 'AC-1 rejected: a source with null tools', v_res);
  v_res := pg_temp.set_pair(v_built, '{spoon}', 'classifier');
  v_report := v_report || pg_temp.line(v_res like '%recipes_extra_tools_check%', 'AC-1 rejected: {spoon}', v_res);
  v_res := pg_temp.set_pair(v_built, '{}', 'robot');
  v_report := v_report || pg_temp.line(v_res like '%recipes_extra_tools_source_check%', 'AC-1 rejected: an unknown source', v_res);

  -- AC-4: edits. Unchanged boxes keep a classifier value; a pick overwrites
  -- it as admin; {} is a real pick.
  perform pg_temp.set_pair(v_stirred, '{strainer}', 'classifier');
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', false, null);
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_stirred) = '{strainer}/classifier',
    'AC-4 edit without setting keeps the classifier value', pg_temp.state_of(v_stirred) || ' ' || left(v_res, 40));
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', true, array['strainer', 'muddler']);
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_stirred) = '{strainer,muddler}/admin',
    'AC-4 ticking muddler stores both as admin', pg_temp.state_of(v_stirred));
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', true, '{}');
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_stirred) = '{}/admin',
    'AC-4 unticking both stores {} as admin', pg_temp.state_of(v_stirred));
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', true, array['strainer']);

  -- AC-4: validation and the admin guard.
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', true, array['shaker']);
  v_report := v_report || pg_temp.line(v_res like '%extra tools must be strainer or muddler%', 'AC-4 rejected: an unknown tool', v_res);
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', true, null);
  v_report := v_report || pg_temp.line(v_res like '%extra tools must be strainer or muddler%', 'AC-4 rejected: set with null', v_res);
  v_res := pg_temp.save(v_admin, v_stirred, 'Gearcheck Stirred', 'stir', true, array['strainer', null]);
  v_report := v_report || pg_temp.line(v_res like '%extra tools must be strainer or muddler%', 'AC-4 rejected: a null entry', v_res);
  v_report := v_report || pg_temp.line(pg_temp.state_of(v_stirred) = '{strainer}/admin',
    'AC-4 a rejected save changes nothing', pg_temp.state_of(v_stirred));
  v_res := pg_temp.save(v_a, v_stirred, 'Gearcheck Stirred', 'stir', true, '{}');
  v_report := v_report || pg_temp.line(v_res like '%not authorized%' and pg_temp.state_of(v_stirred) = '{strainer}/admin',
    'AC-4 a non admin is denied', v_res);
  v_res := pg_temp.run_as('anon', null, format(
    $q$select public.admin_upsert_recipe(p_recipe_id => %L::uuid, p_name => 'x', p_instructions => 'x', p_glass => null, p_alcoholic_status => 'alcoholic', p_region => null, p_ingredients => '[]'::jsonb, p_tags => '[]'::jsonb, p_set_extra_tools => true, p_extra_tools => '{}')::text$q$,
    v_stirred));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-4 anon cannot call admin_upsert_recipe', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public._upsert_recipe_core('admin', null, null, null, %L::uuid, 'x', 'x', null, 'alcoholic', null, '[{"name":"Gin"}]'::jsonb, null, null, false, null, false, null, true, '{}')::text$q$,
    v_stirred));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-4 nobody calls _upsert_recipe_core directly', v_res);

  -- AC-6: chip order. tools = {} → method tool, strainer, muddler.
  perform pg_temp.set_gear(v_a, '{}', false);
  v_res := pg_temp.search_tools(v_a, 'Gearcheck Shaken', v_shaken);
  v_report := v_report || pg_temp.line(v_res = '{shaker,strainer,muddler}', 'AC-6 search order: shaker, strainer, muddler', v_res);

  -- AC-5: no substitution. A shaker covers the mixing glass, never a strainer.
  perform pg_temp.set_gear(v_a, '{shaker}', false);
  v_res := pg_temp.search_tools(v_a, 'Gearcheck Stirred', v_stirred);
  v_report := v_report || pg_temp.line(v_res = '{strainer}', 'AC-5 a shaker does not cover a strainer', v_res);
  v_res := pg_temp.search_tools(v_a, 'Gearcheck Shaken', v_shaken);
  v_report := v_report || pg_temp.line(v_res = '{strainer,muddler}', 'AC-5 shaker owned, strainer and muddler still missing', v_res);

  -- AC-5: owning both clears them.
  perform pg_temp.set_gear(v_a, '{shaker,strainer,muddler}', false);
  v_res := pg_temp.search_tools(v_a, 'Gearcheck Shaken', v_shaken);
  v_res2 := pg_temp.search_tools(v_a, 'Gearcheck Stirred', v_stirred);
  v_report := v_report || pg_temp.line(v_res = '<null>' and v_res2 = '<null>', 'AC-5 owned tools give no chip', v_res || ' ' || v_res2);

  -- AC-6: unclassified. A built recipe with null extra_tools and tools = {}
  -- shows no chip, and only_my_gear keeps it.
  perform pg_temp.set_gear(v_a, '{}', true);
  v_res := pg_temp.search_tools(v_a, 'Gearcheck Built', v_built);
  v_report := v_report || pg_temp.line(v_res = '<null>', 'AC-6 unclassified never labels or hides', v_res);

  -- AC-6: every listed row agrees with the rule, browse all, tools = {}.
  perform pg_temp.set_gear(v_a, '{}', false);
  v_res := pg_temp.judge(pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rows_sql(
    $q$public.search_recipes('', null, 50, 0, 'en', 'popular', false, true)$q$)), '{}', false);
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 3) <> '0',
    'AC-6 search rows follow the order rule (tools {})', v_res || ' (bad, with chips, rows)');
  perform pg_temp.set_gear(v_a, '{shaker,muddler}', false);
  v_res := pg_temp.judge(pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rows_sql(
    $q$public.search_recipes('', null, 50, 0, 'en', 'az', false, true)$q$)), '{shaker,muddler}', false);
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 3) <> '0',
    'AC-6 search rows follow the order rule (tools {shaker,muddler})', v_res || ' (bad, with chips, rows)');

  -- AC-6: a row missing three tools is hidden once. For 'Gearcheck',
  -- hidden_by_gear with the toggle on equals the rows with a chip when off,
  -- and the on list is shorter by exactly that.
  perform pg_temp.set_gear(v_a, '{}', false);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    $q$select count(*)::text || ',' || count(*) filter (where s.missing_tools is not null)::text
       from public.search_recipes('Gearcheck', null, 50, 0, 'en', 'popular', false, true) s$q$);
  v_off := split_part(v_res, ',', 1)::int;
  v_missing := split_part(v_res, ',', 2)::int;
  perform pg_temp.set_gear(v_a, '{}', true);
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    $q$select count(*)::text || ',' || coalesce(min(s.hidden_by_gear), 0)::text
       from public.search_recipes('Gearcheck', null, 50, 0, 'en', 'popular', false, true) s$q$);
  v_on := split_part(v_res2, ',', 1)::int;
  v_hidden := split_part(v_res2, ',', 2)::int;
  v_report := v_report || pg_temp.line(v_missing >= 2 and v_off < 50 and v_hidden = v_missing and v_on = v_off - v_missing,
    'AC-6 search hidden_by_gear counts each row once', format('off %s, with chips %s, on %s, hidden %s', v_off, v_missing, v_on, v_hidden));

  -- AC-6, AC-9: unset. B has no gear row: no chips, nothing hidden, and B
  -- never sees A's tools. Then a row with tools null: the same.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    $q$select count(*) filter (where s.missing_tools is not null or s.hidden_by_gear <> 0)::text || ',' || count(*)::text
       from public.search_recipes('Gearcheck', null, 50, 0, 'en', 'popular', false, true) s$q$);
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) = v_off::text,
    'AC-9 no gear row: no chips, nothing hidden, A''s tools ignored', v_res);
  perform pg_temp.set_gear(v_b, null, true);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    $q$select count(*) filter (where s.missing_tools is not null or s.hidden_by_gear <> 0)::text || ',' || count(*)::text
       from public.search_recipes('Gearcheck', null, 50, 0, 'en', 'popular', false, true) s$q$);
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) = v_off::text,
    'AC-9 tools null: no chips, nothing hidden', v_res);
  delete from public.user_gear where user_id = v_b;

  -- Ownership: the widened tools check, and B cannot touch A's row.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_gear (user_id, tools) values (%L, ''{strainer,muddler}'')', v_b));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-5 a user can own a strainer and a muddler', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('update public.user_gear set tools = ''{spoon}'' where user_id = %L', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-5 an unknown tool is still rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with u as (update public.user_gear set tools = ''{strainer}'' where user_id = %L returning 1) select count(*)::text from u', v_a));
  v_report := v_report || pg_temp.line(v_res = '0' and (select tools from public.user_gear where user_id = v_a) = '{}'::text[],
    'AC-9 B cannot change A''s gear', v_res);

  -- Pantry drink ideas: A owns only gin, so the three fixtures are full
  -- matches. The first argument is max_ratio (the share of ingredients
  -- allowed to be missing), so 1.0 lists every recipe.
  insert into public.pantry_items (user_id, ingredient_id)
  select v_a, i.id from public.ingredients i where i.normalized_name = 'gin';
  perform pg_temp.set_gear(v_a, '{}', false);
  v_res := pg_temp.match_tools(v_a, v_shaken);
  v_report := v_report || pg_temp.line(v_res = '{shaker,strainer,muddler}', 'AC-6 drink ideas order: shaker, strainer, muddler', v_res);
  perform pg_temp.set_gear(v_a, '{shaker}', false);
  v_res := pg_temp.match_tools(v_a, v_stirred);
  v_report := v_report || pg_temp.line(v_res = '{strainer}', 'AC-5 drink ideas: a shaker does not cover a strainer', v_res);
  perform pg_temp.set_gear(v_a, '{}', true);
  v_res := pg_temp.match_tools(v_a, v_built);
  v_report := v_report || pg_temp.line(v_res = '<null>', 'AC-6 drink ideas: unclassified never labels or hides', v_res);

  -- max_ratio 1.0 lists the whole catalog, so every page is read (off and
  -- on) before the counts are compared.
  perform pg_temp.set_gear(v_a, '{}', false);
  v_bad := 0;
  v_missing := 0;
  v_off := 0;
  for v_page in 0..60 loop
    v_res := pg_temp.judge(pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rows_sql(format(
      $q$public.match_recipes_to_pantry(1.0, 50, %s, 'en', false, true)$q$, v_page * 50))), '{}', false);
    v_bad := v_bad + split_part(v_res, ',', 1)::int;
    v_missing := v_missing + split_part(v_res, ',', 2)::int;
    v_off := v_off + split_part(v_res, ',', 3)::int;
    exit when split_part(v_res, ',', 3)::int < 50;
  end loop;
  v_report := v_report || pg_temp.line(v_bad = 0 and v_off > 0, 'AC-6 drink ideas rows follow the order rule (every page)',
    format('bad %s, with chips %s, rows %s', v_bad, v_missing, v_off));
  perform pg_temp.set_gear(v_a, '{}', true);
  v_on := 0;
  v_hidden := null;
  for v_page in 0..60 loop
    v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), format(
      $q$select count(*)::text || ',' || coalesce(min(m.hidden_by_gear), -1)::text
         from public.match_recipes_to_pantry(1.0, 50, %s, 'en', false, true) m$q$, v_page * 50));
    v_on := v_on + split_part(v_res2, ',', 1)::int;
    if v_hidden is null and split_part(v_res2, ',', 2)::int >= 0 then
      v_hidden := split_part(v_res2, ',', 2)::int;
    end if;
    exit when split_part(v_res2, ',', 1)::int < 50;
  end loop;
  v_report := v_report || pg_temp.line(v_missing >= 2 and v_hidden = v_missing and v_on = v_off - v_missing,
    'AC-6 drink ideas hidden_by_gear counts each row once', format('off %s, with chips %s, on %s, hidden %s', v_off, v_missing, v_on, v_hidden));
  -- B saved its own gear above; clear it so B is unset again.
  delete from public.user_gear where user_id = v_b;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    $q$select count(*) filter (where m.missing_tools is not null or m.hidden_by_gear <> 0)::text
       from public.match_recipes_to_pantry(1.0, 50, 0, 'en', false, true) m$q$);
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-9 drink ideas: B never sees A''s tools', v_res);

  -- AC-9: mocktails only works with the new tools as with the old. Toggle
  -- off: every row mocktail safe and following the rule. Toggle on: still
  -- mocktail safe, no row with a chip.
  perform pg_temp.set_gear(v_a, '{shaker,mixing_glass,blender}', false);
  v_res := pg_temp.judge(pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rows_sql(
    $q$public.search_recipes('', null, 50, 0, 'en', 'popular', true, true)$q$)), '{shaker,mixing_glass,blender}', true);
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 3) <> '0',
    'AC-9 mocktails only: safe rows, strainer and muddler chips follow the rule', v_res || ' (bad, with chips, rows)');
  perform pg_temp.set_gear(v_a, '{shaker,mixing_glass,blender}', true);
  v_res := pg_temp.judge(pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rows_sql(
    $q$public.search_recipes('', null, 50, 0, 'en', 'popular', true, true)$q$)), '{shaker,mixing_glass,blender}', true);
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) = '0' and split_part(v_res, ',', 3) <> '0',
    'AC-9 mocktails only with only_my_gear: safe rows, none needing a strainer or muddler', v_res || ' (bad, with chips, rows)');

  raise exception 'strainer_muddler_gear_check report:%', v_report;
end;
$check$;

rollback;
