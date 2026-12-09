-- Hand run database checks for spec 0085 (food pairing suggestions), build
-- plan task 6 (AC-2, AC-8, AC-9, AC-10, AC-11).
-- Paste into the Supabase SQL editor after applying
-- 20261206130000_food_pairings.sql and 20261206182518_food_pairing_seed.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every fixture food, recipe, and pairing is rolled back. The
-- exception message IS the report: a PASS/FAIL line per check. Errors come
-- back as ERR:<sqlstate>:<message>.
-- Spec: docs/specs/0085-food-pairing-suggestions/index.md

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
  -- EXECUTE ... INTO needs a RETURNING on a write (see gear_search_check.sql).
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
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, coalesce(p_detail, 'null'));
$$;

-- Runs one statement as the table owner and returns 'ok' or ERR:<sqlstate>.
create function pg_temp.try(p_sql text)
returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'ERR:' || sqlstate || ':' || sqlerrm;
end;
$$;

-- A recipe's foods in position order, as 'a,b,c' ('' when none).
create function pg_temp.foods_of(p_recipe uuid)
returns text
language sql
as $$
  select coalesce(string_agg(p.food_id, ',' order by p.position), '')
  from public.recipe_food_pairings p
  where p.recipe_id = p_recipe;
$$;

do $check$
declare
  v_report text := '';
  v_res text;
  v_member uuid := gen_random_uuid();
  v_admin uuid;
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_gone uuid := gen_random_uuid();
  v_reviewed timestamptz;
  v_bad_fns text;
begin
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  if v_admin is null then
    raise exception 'no admin user found; this check needs one';
  end if;

  -- Fixtures, written as the table owner (seed migrations are the only writer).
  -- Four foods: zz_check_d has no translation at all, zz_check_a has es only.
  insert into public.pairing_foods (id, name, food_group, sort_order) values
    ('zz_check_a', 'Zz check alpha', 'snack', 90),
    ('zz_check_b', 'Zz check bravo', 'cheese', 90),
    ('zz_check_c', 'Zz check charlie', 'dessert', 90),
    ('zz_check_d', 'Zz check delta', 'meat', 90);
  insert into public.pairing_food_translations (food_id, locale, name) values
    ('zz_check_a', 'es', 'Zz alfa'),
    ('zz_check_b', 'es', 'Zz bravo es'),
    ('zz_check_b', 'ja', 'Zz ブラボー');

  insert into public.recipes (id, name, instructions, source_id, source, alcoholic_status, deleted_at)
  values
    (v_a, 'Pairingcheck One', 'Stir.', 'pairingcheck-' || v_a, 'admin', 'alcoholic', null),
    (v_b, 'Pairingcheck Two', 'Stir.', 'pairingcheck-' || v_b, 'admin', 'alcoholic', null),
    (v_gone, 'Pairingcheck Gone', 'Stir.', 'pairingcheck-' || v_gone, 'admin', 'alcoholic', now());

  -- AC-10: RLS is on for all three tables.
  v_report := v_report || pg_temp.line(
    (select bool_and(relrowsecurity) from pg_class
      where oid in ('public.pairing_foods'::regclass, 'public.pairing_food_translations'::regclass,
                    'public.recipe_food_pairings'::regclass)),
    'AC-10 RLS enabled on the three pairing tables', 'pg_class');

  -- Anyone can read all three tables.
  v_res := pg_temp.run_as('anon', null,
    'select count(*)::text from public.pairing_foods where id like ''zz_check_%''');
  v_report := v_report || pg_temp.line(v_res = '4', 'AC-10 a guest reads pairing_foods', v_res);
  v_res := pg_temp.run_as('anon', null,
    'select count(*)::text from public.pairing_food_translations where food_id like ''zz_check_%''');
  v_report := v_report || pg_temp.line(v_res = '3', 'AC-10 a guest reads pairing_food_translations', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    'select count(*)::text from public.recipe_food_pairings');
  v_report := v_report || pg_temp.line(v_res !~ '^ERR', 'AC-10 a member reads recipe_food_pairings', v_res);

  -- No client writes any of them directly.
  v_res := pg_temp.run_as('anon', null,
    'insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_guest'', ''Zz guest'', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 guest insert into pairing_foods refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    'insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_member'', ''Zz member'', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 member insert into pairing_foods refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    'update public.pairing_food_translations set name = ''changed'' where food_id = ''zz_check_a''');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 member update of a translation refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    format('insert into public.recipe_food_pairings (recipe_id, position, food_id) values (%L, 1, ''zz_check_a'')', v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 member insert into recipe_food_pairings refused', v_res);
  v_res := pg_temp.run_as('anon', null,
    'delete from public.pairing_foods where id = ''zz_check_d''');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 guest delete of a food refused', v_res);

  -- AC-10: data rules on the food list.
  v_res := pg_temp.try('insert into public.pairing_foods (id, name, food_group, sort_order) values (''Zz_upper'', ''Zz upper'', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 an uppercase slug is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz-dash'', ''Zz dash'', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a slug with a hyphen is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.pairing_foods (id, name, food_group, sort_order) values (%L, ''Zz long slug'', ''snack'', 1)', 'z' || repeat('a', 41)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a 42 character slug is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_group'', ''Zz group'', ''drinks'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a food group outside the six is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_blank'', ''   '', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a blank food name is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_long'', %L, ''snack'', 1)', repeat('n', 61)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a 61 character food name is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_padded'', '' Zz padded'', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 an untrimmed food name is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_foods (id, name, food_group, sort_order) values (''zz_dupe'', ''ZZ CHECK ALPHA'', ''snack'', 1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-10 the same English name in another case is rejected', v_res);

  v_res := pg_temp.try('insert into public.pairing_food_translations (food_id, locale, name) values (''zz_check_c'', ''en'', ''Zz en'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 an en translation row is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_food_translations (food_id, locale, name) values (''zz_check_c'', ''xx'', ''Zz xx'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 an unknown translation locale is rejected', v_res);
  v_res := pg_temp.try('insert into public.pairing_food_translations (food_id, locale, name) values (''zz_check_c'', ''fr'', ''  '')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a blank translation is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.pairing_food_translations (food_id, locale, name) values (''zz_check_c'', ''fr'', %L)', repeat('n', 61)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 a 61 character translation is rejected', v_res);

  -- AC-10: data rules on recipe_food_pairings rows (as the owner, past the RPCs).
  insert into public.recipe_food_pairings (recipe_id, position, food_id) values (v_b, 1, 'zz_check_a');
  v_res := pg_temp.try(format('insert into public.recipe_food_pairings (recipe_id, position, food_id) values (%L, 0, ''zz_check_b'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 position 0 is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.recipe_food_pairings (recipe_id, position, food_id) values (%L, 4, ''zz_check_b'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-10 position 4 is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.recipe_food_pairings (recipe_id, position, food_id) values (%L, 2, ''zz_check_a'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-10 the same food twice on one recipe is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.recipe_food_pairings (recipe_id, position, food_id) values (%L, 1, ''zz_check_b'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-10 the same position twice on one recipe is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.recipe_food_pairings (recipe_id, position, food_id) values (%L, 2, ''zz_nope'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23503:%', 'AC-10 an unknown food id is rejected', v_res);
  v_res := pg_temp.try('delete from public.pairing_foods where id = ''zz_check_a''');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23503:%', 'AC-10 deleting a food a recipe uses is refused', v_res);
  delete from public.recipe_food_pairings where recipe_id = v_b;
  v_res := pg_temp.try('delete from public.pairing_foods where id = ''zz_check_d''');
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-10 deleting an unused food works', v_res);
  insert into public.pairing_foods (id, name, food_group, sort_order) values ('zz_check_d', 'Zz check delta', 'meat', 90);

  -- AC-8: apply_recipe_pairings grants.
  v_report := v_report || pg_temp.line(
    not has_function_privilege('anon', 'public.apply_recipe_pairings(jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'public.apply_recipe_pairings(jsonb)', 'execute')
      and has_function_privilege('service_role', 'public.apply_recipe_pairings(jsonb)', 'execute'),
    'AC-8 only the service role can execute apply_recipe_pairings', 'grants');
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_a","zz_check_b"]}]'::jsonb)::text$q$, v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-8 a member calling apply_recipe_pairings gets permission denied', v_res);

  -- AC-8, AC-10: one bad row rejects the whole payload.
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_a","zz_check_b"]},{"id":"%s","food_ids":["zz_check_c"]}]'::jsonb)::text$q$, v_a, v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%' and pg_temp.foods_of(v_a) = '',
    'AC-8 a count of 1 raises 22023 and writes no other recipe', v_res);
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_a","zz_check_b","zz_check_c","zz_check_d"]}]'::jsonb)::text$q$, v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 a count of 4 raises 22023', v_res);
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_a","zz_nope"]}]'::jsonb)::text$q$, v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-8 an unknown food id raises 22023', v_res);
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_a","zz_check_a"]}]'::jsonb)::text$q$, v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-8 a duplicate food raises 22023', v_res);
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_a","zz_check_b"]}]'::jsonb)::text$q$, v_gone));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-8 a deleted recipe raises 22023', v_res);
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":[]},{"id":"%s","food_ids":["zz_check_a","zz_check_b"]}]'::jsonb)::text$q$, v_a, v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-8 a recipe listed twice raises 22023', v_res);
  v_res := pg_temp.run_as('service_role', null,
    $q$select public.apply_recipe_pairings('{"id":"x"}'::jsonb)::text$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-8 a non array payload raises 22023', v_res);
  v_report := v_report || pg_temp.line(
    (select pairings_reviewed_at is null from public.recipes where id = v_a),
    'AC-8 rejected payloads leave pairings_reviewed_at null', 'recipes');

  -- AC-8: a valid payload writes positions in file order and stamps both recipes.
  -- The write RPCs return void, which reads back as '' (not 'ok'), so success
  -- is "no ERR".
  v_res := pg_temp.run_as('service_role', null,
    format($q$select public.apply_recipe_pairings('[{"id":"%s","food_ids":["zz_check_c","zz_check_a","zz_check_b"]},{"id":"%s","food_ids":[]}]'::jsonb)::text$q$, v_a, v_b));
  v_report := v_report || pg_temp.line(v_res !~ '^ERR' and pg_temp.foods_of(v_a) = 'zz_check_c,zz_check_a,zz_check_b',
    'AC-8 a valid payload writes positions 1 to 3 in file order', pg_temp.foods_of(v_a));
  v_report := v_report || pg_temp.line(
    (select bool_and(pairings_reviewed_at is not null) from public.recipes where id in (v_a, v_b)),
    'AC-8 both recipes are stamped, including the one left with none', 'recipes');

  -- AC-2: fetch_recipe_detail names in the page locale, English fallback.
  v_res := pg_temp.run_as('anon', null,
    format('select food_pairings::text from public.fetch_recipe_detail(%L, ''es'')', v_a));
  v_report := v_report || pg_temp.line(
    v_res::jsonb = '[{"id":"zz_check_c","name":"Zz check charlie","position":1},{"id":"zz_check_a","name":"Zz alfa","position":2},{"id":"zz_check_b","name":"Zz bravo es","position":3}]'::jsonb,
    'AC-2 es names, English for a food with no es row, in position order', v_res);
  v_res := pg_temp.run_as('anon', null,
    format('select string_agg(e->>''name'', '','' order by (e->>''position'')::int) from public.fetch_recipe_detail(%L, ''ja'') d, jsonb_array_elements(d.food_pairings) e', v_a));
  v_report := v_report || pg_temp.line(v_res = 'Zz check charlie,Zz check alpha,Zz ブラボー',
    'AC-2 ja falls back to English per food', v_res);
  v_res := pg_temp.run_as('anon', null,
    format('select food_pairings::text from public.fetch_recipe_detail(%L, ''en'')', v_b));
  v_report := v_report || pg_temp.line(v_res = '[]', 'AC-1 a recipe with none returns []', v_res);

  -- AC-9, AC-10: admin_set_recipe_pairings.
  v_report := v_report || pg_temp.line(
    not has_function_privilege('anon', 'public.admin_set_recipe_pairings(uuid, text[])', 'execute'),
    'AC-9 guests cannot execute admin_set_recipe_pairings', 'grants');
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_a'',''zz_check_b''])::text', v_b));
  v_report := v_report || pg_temp.line(v_res like '%not authorized%', 'AC-9 a non admin gets not authorized', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_a''])::text', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 admin count of 1 raises 22023', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_a'',''zz_check_b'',''zz_check_c'',''zz_check_d''])::text', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 admin count of 4 raises 22023', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_a'',''zz_check_a''])::text', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 admin duplicate raises 22023', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_a'',''zz_nope''])::text', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 admin unknown food raises 22023', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, null)::text', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 admin null list raises 22023', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_a'',''zz_check_b''])::text', v_gone));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 admin on a deleted recipe raises 22023', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, array[''zz_check_d'',''zz_check_b''])::text', v_b));
  v_report := v_report || pg_temp.line(v_res !~ '^ERR' and pg_temp.foods_of(v_b) = 'zz_check_d,zz_check_b',
    'AC-9 an admin save writes positions in array order', pg_temp.foods_of(v_b));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    format('select public.admin_set_recipe_pairings(%L, ''{}''::text[])::text', v_b));
  v_report := v_report || pg_temp.line(v_res !~ '^ERR' and pg_temp.foods_of(v_b) = '',
    'AC-9 an empty list clears the recipe''s pairings', v_res);

  -- AC-11: no recipe write path mentions the pairing table or columns.
  v_res := (
    select count(distinct p.proname)::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('import_catalog', 'import_custom_recipes', 'admin_upsert_recipe',
                        '_upsert_recipe_core', 'admin_approve_recipe_submission',
                        'save_recipe_version')
  );
  v_report := v_report || pg_temp.line(v_res = '6', 'AC-11 setup: all six write functions found', v_res);
  select string_agg(distinct p.proname, ',') into v_bad_fns
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in ('import_catalog', 'import_custom_recipes', 'admin_upsert_recipe',
                      '_upsert_recipe_core', 'admin_approve_recipe_submission',
                      'save_recipe_version')
    and p.prosrc ~* '(recipe_food_pairings|pairings_reviewed_at|pairings_source)';
  v_report := v_report || pg_temp.line(v_bad_fns is null,
    'AC-11 import, admin upsert, approve, and version functions never write pairings', coalesce(v_bad_fns, 'none'));

  -- AC-11: editing a paired recipe's ingredients keeps its pairings.
  select pairings_reviewed_at into v_reviewed from public.recipes where id = v_a;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    $q$select public.admin_upsert_recipe(%L, 'Pairingcheck One', 'Shake.', null, 'alcoholic', null, '[{"name":"Gin","measure":"2 oz","sortOrder":0},{"name":"Lime juice","measure":"1 oz","sortOrder":1}]'::jsonb, '[]'::jsonb)::text$q$,
    v_a));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and pg_temp.foods_of(v_a) = 'zz_check_c,zz_check_a,zz_check_b'
      and (select pairings_reviewed_at from public.recipes where id = v_a) = v_reviewed,
    'AC-11 an admin ingredient edit keeps pairings and pairings_reviewed_at', v_res);

  -- Recipe delete cascades its pairings.
  delete from public.recipes where id = v_a;
  v_report := v_report || pg_temp.line(pg_temp.foods_of(v_a) = '',
    'AC-10 deleting a recipe row cascades its pairings', 'fk');

  raise exception 'food_pairings_check report:%', v_report;
end;
$check$;

rollback;
