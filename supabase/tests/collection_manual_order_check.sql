-- Hand run database checks for spec 0112 (manual order in a collection),
-- build plan task 1 (AC-1, AC-2, AC-6 to AC-10).
-- Paste into the Supabase SQL editor after applying
-- 20261230120000_collection_manual_order.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, collection, and drink is rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- The unique position constraint is deferred to commit, and this script
-- never commits, so it checks it with SET CONSTRAINTS ... IMMEDIATE.
-- Not covered here: truly concurrent moves, adds, and removes (one SQL editor
-- session cannot race itself). Those AC-10 races run from
-- `pnpm --filter @bartendingapp/shared check-collection-races`.
-- Also not covered: comparing each collection's order before and after the
-- backfill. This script runs after the migration, so it can only check that
-- no positions repeat. The runtime verify (2026-12-30) confirmed that the
-- 5 collections that existed before the migration kept their order.
-- Spec: docs/specs/0112-collection-manual-order/index.md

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

-- The stored order of one collection, top first, as comma separated ids.
create function pg_temp.stored_order(p_collection uuid)
returns text
language sql
as $$
  select coalesce(string_agg(cr.recipe_id::text, ',' order by cr.position, cr.recipe_id), '')
  from public.collection_recipes cr
  where cr.collection_id = p_collection;
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();   -- signed in owner
  v_b uuid := gen_random_uuid();   -- guest, another user
  v_coll uuid;
  v_mix uuid;
  v_r uuid[];
  v_safe uuid[];
  v_unsafe uuid;
  v_res text;
  v_expected text;
  v_token text;
  v_copy uuid;
  v_before timestamptz;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  select r.id into v_unsafe from public.recipes r
  where r.deleted_at is null and r.id not in (select ms.id from public.mocktail_safe_recipes ms)
  order by r.id limit 1;
  -- Four drinks for the ordered collection, never the unsafe one, so it can
  -- stand in for "a drink not in the collection".
  select array_agg(id) into v_r
  from (select id from public.recipes where deleted_at is null and id <> v_unsafe order by id limit 4) r;
  select array_agg(id) into v_safe
  from (
    select ms.id from public.mocktail_safe_recipes ms
    join public.recipes r on r.id = ms.id
    where r.deleted_at is null
    order by ms.id limit 2
  ) s;

  -- Schema shape.
  v_report := v_report || pg_temp.line(
    (select a.attnotnull from pg_attribute a
     where a.attrelid = 'public.collection_recipes'::regclass and a.attname = 'position')
    and (select pg_get_expr(d.adbin, d.adrelid) from pg_attrdef d
         join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
         where d.adrelid = 'public.collection_recipes'::regclass and a.attname = 'position') = '0'
    and (select c.condeferrable and c.condeferred from pg_constraint c
         where c.conname = 'collection_recipes_position_key'),
    'AC-10 position is not null, default 0, unique deferrable', 'catalog');

  v_report := v_report || pg_temp.line(
    not exists (
      select 1 from (
        select collection_id, position, count(*) as n
        from public.collection_recipes group by collection_id, position
      ) d where d.n > 1),
    'AC-1 no two drinks share a position in any live collection', 'live rows');

  -- AC-2: drinks added one by one land on top, so the order is newest first.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.collections (name) values ('Tiki night') returning id::text$q$);
  v_coll := v_res::uuid;
  for i in 1..4 loop
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
      format($q$insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L)
                on conflict (collection_id, recipe_id) do nothing returning 'ok'$q$, v_coll, v_r[i]));
  end loop;
  v_expected := array_to_string(array[v_r[4], v_r[3], v_r[2], v_r[1]]::text[], ',');
  v_report := v_report || pg_temp.line(pg_temp.stored_order(v_coll) = v_expected,
    'AC-2 each new drink lands on top', pg_temp.stored_order(v_coll));

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L)
              on conflict (collection_id, recipe_id) do nothing returning 'ok'$q$, v_coll, v_r[1]));
  v_report := v_report || pg_temp.line(v_res = 'ok' and pg_temp.stored_order(v_coll) = v_expected,
    'AC-2 re adding a drink is a no op and does not move it', v_res);

  -- AC-1: the owner read follows the stored order, and loads up to 200.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select string_agg(f.id::text, ',' order by f.n)
              from public.fetch_collection_recipes(%L, 'en', 300, 0, false)
                with ordinality f(id, name, image_url, alcoholic_status, base_name, n)$q$, v_coll));
  v_report := v_report || pg_temp.line(v_res = v_expected,
    'AC-1 fetch_collection_recipes follows position, limit above 50 allowed', v_res);

  -- AC-4, AC-7: move the bottom drink to the top; positions renumber from 1
  -- and the collection's updated_at moves.
  alter table public.collections disable trigger collections_set_updated_at;
  update public.collections set updated_at = now() - interval '1 day' where id = v_coll;
  alter table public.collections enable trigger collections_set_updated_at;
  select updated_at into v_before from public.collections where id = v_coll;

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, %L)) m', v_coll, v_r[1], v_r[4]));
  v_expected := array_to_string(array[v_r[1], v_r[4], v_r[3], v_r[2]]::text[], ',');
  v_report := v_report || pg_temp.line(
    pg_temp.stored_order(v_coll) = v_expected
      and (select array_agg(position order by position) from public.collection_recipes
           where collection_id = v_coll) = array[1, 2, 3, 4]
      and (select updated_at from public.collections where id = v_coll) > v_before,
    'AC-4 move to top renumbers 1..n and bumps updated_at', v_res || ' ' || pg_temp.stored_order(v_coll));

  -- AC-5: a move to the end (null neighbor) and a move into the middle.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, null)) m', v_coll, v_r[1]));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, %L)) m', v_coll, v_r[2], v_r[3]));
  v_expected := array_to_string(array[v_r[4], v_r[2], v_r[3], v_r[1]]::text[], ',');
  v_report := v_report || pg_temp.line(pg_temp.stored_order(v_coll) = v_expected,
    'AC-5 move to end and move before a middle neighbor', pg_temp.stored_order(v_coll));

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, %L)) m', v_coll, v_r[2], v_r[2]));
  v_report := v_report || pg_temp.line(v_res = 'ok' and pg_temp.stored_order(v_coll) = v_expected,
    'AC-4 moving a drink before itself is a no op', v_res);

  -- AC-2: an add after a reorder still lands on top.
  delete from public.collection_recipes where collection_id = v_coll and recipe_id = v_r[3];
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L)
              on conflict (collection_id, recipe_id) do nothing returning 'ok'$q$, v_coll, v_r[3]));
  v_expected := array_to_string(array[v_r[3], v_r[4], v_r[2], v_r[1]]::text[], ',');
  v_report := v_report || pg_temp.line(pg_temp.stored_order(v_coll) = v_expected,
    'AC-2 add after a reorder lands on top', pg_temp.stored_order(v_coll));

  -- AC-6, AC-10: a drink or neighbor not in the collection, and another user.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, null)) m', v_coll, v_unsafe));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-6 drink not in the collection', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, %L)) m', v_coll, v_r[1], v_unsafe));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-6 neighbor not in the collection', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, %L)) m', v_coll, v_r[1], v_r[3]));
  v_report := v_report || pg_temp.line(
    v_res like 'ERR:P0001:not_found%' and pg_temp.stored_order(v_coll) = v_expected,
    'AC-10 another user gets not_found, order unchanged', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, null)) m', gen_random_uuid(), v_r[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-10 missing collection', v_res);

  v_res := pg_temp.run_as('anon', null,
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, null)) m', v_coll, v_r[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 anon cannot execute move', v_res);

  v_report := v_report || pg_temp.line(
    not has_function_privilege('anon', 'public.collection_recipes_set_position()', 'execute')
      and not has_function_privilege('authenticated', 'public.collection_recipes_set_position()', 'execute'),
    'AC-10 trigger function not executable by clients', 'privileges');

  -- AC-10: clients can't write position through the table API.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.collection_recipes (collection_id, recipe_id, position) values (%L, %L, 99) returning %L',
      v_coll, v_unsafe, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 insert with position denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.collection_recipes set position = 99 where collection_id = %L returning %L', v_coll, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 update of position denied', v_res);

  -- AC-8: mocktails mode moves keep a hidden drink's place among the rest.
  -- Stored order: safe1, unsafe, safe2. In mocktails mode the client sees
  -- safe1, safe2 and moves safe2 before safe1.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.collections (name) values ('Mixed') returning id::text$q$);
  v_mix := v_res::uuid;
  foreach v_res in array array[v_safe[2], v_unsafe, v_safe[1]]::text[] loop
    perform pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
      format($q$insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L)
                on conflict (collection_id, recipe_id) do nothing returning 'ok'$q$, v_mix, v_res));
  end loop;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select string_agg(f.id::text, ',' order by f.n)
              from public.fetch_collection_recipes(%L, 'en', 200, 0, true)
                with ordinality f(id, name, image_url, alcoholic_status, base_name, n)$q$, v_mix));
  v_report := v_report || pg_temp.line(v_res = v_safe[1]::text || ',' || v_safe[2]::text,
    'AC-8 mocktails read shows only safe drinks in order', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select ''ok'' from (select public.move_collection_recipe(%L, %L, %L)) m', v_mix, v_safe[2], v_safe[1]));
  v_expected := array_to_string(array[v_safe[2], v_safe[1], v_unsafe]::text[], ',');
  v_report := v_report || pg_temp.line(pg_temp.stored_order(v_mix) = v_expected,
    'AC-8 hidden drink keeps its place after a visible move', pg_temp.stored_order(v_mix));

  -- AC-7: the Saved cover is the first visible drink.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select coalesce(cover_image_url, 'null') from public.fetch_collections(false) where id = %L$q$, v_coll));
  v_report := v_report || pg_temp.line(
    v_res = coalesce((select image_url from public.recipes where id = v_r[3]), 'null'),
    'AC-7 Saved cover is the first drink in the order', v_res);

  -- AC-1, AC-7, AC-9: shared page order, og cover, and the copy's order.
  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  v_expected := array_to_string(array[v_r[3], v_r[4], v_r[2], v_r[1]]::text[], ',');
  v_res := pg_temp.run_as('anon', null,
    format($q$select string_agg(f.id::text, ',' order by f.n)
              from public.fetch_shared_collection_recipes(%L, 'en', 50, 0, false)
                with ordinality f(id, name, image_url, alcoholic_status, base_name, n)$q$, v_token));
  v_report := v_report || pg_temp.line(v_res = v_expected, 'AC-1 shared page follows the owner order', v_res);

  v_res := pg_temp.run_as('anon', null,
    format('select cover_recipe_id::text from public.fetch_shared_collection(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res = v_r[3]::text, 'AC-7 og cover is the first stored drink', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('select new_collection_id::text from public.copy_shared_collection(%L)', v_token));
  v_copy := v_res::uuid;
  v_report := v_report || pg_temp.line(
    pg_temp.stored_order(v_copy) = v_expected
      and (select array_agg(position order by position) from public.collection_recipes
           where collection_id = v_copy) = array[1, 2, 3, 4],
    'AC-9 copy keeps the order with positions 1..n', pg_temp.stored_order(v_copy));

  -- AC-10: the deferred unique constraint holds for everything written here.
  begin
    set constraints public.collection_recipes_position_key immediate;
    v_report := v_report || pg_temp.line(true, 'AC-10 positions unique per collection at check time', 'immediate');
  exception when others then
    v_report := v_report || pg_temp.line(false, 'AC-10 positions unique per collection at check time', sqlstate || ':' || sqlerrm);
  end;

  raise exception 'collection_manual_order_check report:%', v_report;
end;
$check$;

rollback;
