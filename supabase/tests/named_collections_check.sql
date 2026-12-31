-- Hand run database checks for spec 0073 (named collections), build plan
-- task 1 (AC-2, AC-3, AC-6, AC-7, AC-9 to AC-13).
-- Paste into the Supabase SQL editor after applying
-- 20261130140000_named_collections.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, collection, and drink is rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- Not covered here: two truly concurrent inserts (one SQL editor session
-- cannot race itself); the locks in the limit triggers are what serialize
-- them. Task 10 adds the live integration checks for races.
-- run_as runs each statement with EXECUTE ... INTO, so every insert, update,
-- and delete passed to it needs a RETURNING clause (0 rows reads as 'ok');
-- without one it fails with 42601 and the statement is rolled back.
-- Spec: docs/specs/0073-named-collections/index.md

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

-- p_anonymous null leaves the is_anonymous claim out entirely.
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
  v_a uuid := gen_random_uuid();   -- signed in owner
  v_b uuid := gen_random_uuid();   -- guest
  v_c uuid := gen_random_uuid();   -- guest at the limits
  v_coll uuid;
  v_full uuid;
  v_recipes uuid[];
  v_safe uuid;
  v_unsafe uuid;
  v_res text;
  v_token text;
  v_old_token text;
  v_before timestamptz;
  i int;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now()),
    (v_c, 'authenticated', 'authenticated', true, now(), now());

  select array_agg(id) into v_recipes
  from (select id from public.recipes where deleted_at is null order by id limit 201) r;
  select ms.id into v_safe from public.mocktail_safe_recipes ms order by ms.id limit 1;
  select r.id into v_unsafe from public.recipes r
  where r.deleted_at is null and r.id not in (select ms.id from public.mocktail_safe_recipes ms)
  order by r.id limit 1;

  -- AC-2: create; user_id comes from the session.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.collections (name) values ('Summer')
       returning id::text || '|' || user_id::text$q$);
  v_coll := split_part(v_res, '|', 1)::uuid;
  v_report := v_report || pg_temp.line(split_part(v_res, '|', 2) = v_a::text,
    'AC-2 create sets user_id from session', v_res);

  -- AC-2, AC-11: name rules.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.collections (name) values ('summer') returning 'ok'$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-11 duplicate name ignoring case', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.collections (name) values ('') returning 'ok'$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 empty name', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.collections (name) values (' Padded ') returning 'ok'$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 untrimmed name', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.collections (name) values (%L) returning %L', repeat('x', 61), 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-11 61 character name', v_res);

  -- AC-13: clients can't write user_id or share_token.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.collections (name, user_id) values (%L, %L) returning %L', 'Spoof', v_b, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-13 insert user_id denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.collections set share_token = %L where id = %L returning %L',
      repeat('a', 22), v_coll, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-13 update share_token denied', v_res);

  -- AC-4, AC-1: add two drinks (one twice, a no op) and the touch trigger.
  -- The set_updated_at trigger would overwrite the backdate with now(), which
  -- is fixed for the whole transaction, so it is off while backdating.
  alter table public.collections disable trigger collections_set_updated_at;
  update public.collections set updated_at = now() - interval '1 day' where id = v_coll;
  alter table public.collections enable trigger collections_set_updated_at;
  select updated_at into v_before from public.collections where id = v_coll;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.collection_recipes (collection_id, recipe_id)
              values (%L, %L), (%L, %L) on conflict (collection_id, recipe_id) do nothing returning 'ok'$q$,
      v_coll, v_safe, v_coll, v_unsafe));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.collection_recipes (collection_id, recipe_id)
              values (%L, %L) on conflict (collection_id, recipe_id) do nothing returning 'ok'$q$, v_coll, v_safe));
  v_report := v_report || pg_temp.line(
    (select count(*) from public.collection_recipes where collection_id = v_coll) = 2
      and (select updated_at from public.collections where id = v_coll) > v_before,
    'AC-4 add twice is a no op and bumps updated_at', v_res);

  -- AC-6: mocktail filter on counts and lists.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$select string_agg(visible_count::text, ',') from public.fetch_collections(false)$q$)
    || '/' || pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$select string_agg(visible_count::text, ',') from public.fetch_collections(true)$q$)
    || '/' || pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select count(*)::text from public.fetch_collection_recipes(%L, %L, 50, 0, true)', v_coll, 'en'));
  v_report := v_report || pg_temp.line(v_res = '2/1/1', 'AC-6 mocktails filter counts and list', v_res);

  -- AC-13: another user sees, changes, and deletes nothing.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$select (select count(*) from public.collections where id = %1$L)
              || ',' || (select count(*) from public.collection_recipes where collection_id = %1$L)
              || ',' || (select count(*) from public.fetch_collection_recipes(%1$L))$q$, v_coll));
  v_report := v_report || pg_temp.line(v_res = '0,0,0', 'AC-13 other user reads nothing', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('update public.collections set name = %L where id = %L returning %L', 'Hacked', v_coll, 'hit'))
    || ',' || pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('delete from public.collection_recipes where collection_id = %L returning %L', v_coll, 'hit'))
    || ',' || pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('delete from public.collections where id = %L returning %L', v_coll, 'hit'));
  v_report := v_report || pg_temp.line(
    v_res = 'ok,ok,ok'
      and (select name from public.collections where id = v_coll) = 'Summer'
      and (select count(*) from public.collection_recipes where collection_id = v_coll) = 2,
    'AC-13 other user update and delete touch 0 rows', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L) returning %L',
      v_coll, v_recipes[5], 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-13 other user insert rejected', v_res);

  v_report := v_report || pg_temp.line(
    not has_table_privilege('anon', 'public.collections', 'select')
      and not has_table_privilege('anon', 'public.collection_recipes', 'select')
      and not has_table_privilege('anon', 'public.collections', 'insert')
      and not has_function_privilege('anon', 'public.set_collection_sharing(uuid, text)', 'execute')
      and not has_function_privilege('anon', 'public.copy_shared_collection(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.collection_id_for_token(text)', 'execute'),
    'AC-13 anon has no table access, token helper is internal', 'privileges');

  -- AC-7, AC-13: guests and a missing claim can't share.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, true),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:sign_in_required%', 'AC-13 guest sharing denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, null),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:sign_in_required%', 'AC-13 missing claim denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, false),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-7 non owner gets not_found', v_res);

  -- AC-7: enable, idempotent enable, shared read as anon.
  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  v_report := v_report || pg_temp.line(v_token ~ '^[A-Za-z0-9_-]{22}$' and v_res = v_token,
    'AC-7 enable mints a 22 character token, enable again keeps it', v_token);

  v_res := pg_temp.run_as('anon', null,
    format($q$select name || '|' || coalesce(owned_collection_id::text, 'null') || '|' || coalesce(cover_recipe_id::text, 'null')
              from public.fetch_shared_collection(%L)$q$, v_token))
    || '|' || pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_collection_recipes(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res like 'Summer|null|%|2' and v_res not like '%' || v_a::text || '%',
    'AC-8, AC-13 anon reads shared name and drinks, no ids', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select owned_collection_id::text from public.fetch_shared_collection(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res = v_coll::text, 'AC-10 owner gets owned_collection_id', v_res);

  -- AC-10: copy by B, who already has a "SUMMER".
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    $q$insert into public.collections (name) values ('SUMMER') returning 'ok'$q$);
  -- The copy's row is read in a second statement: the statement that calls
  -- copy_shared_collection can't see the row the function inserts.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format($q$select s.new_collection_id::text || '|' || s.copied_count
              from public.copy_shared_collection(%L) s$q$, v_token));
  v_res := coalesce(pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('select name from public.collections where id = %L', split_part(v_res, '|', 1)::uuid)), '?')
    || '|' || split_part(v_res, '|', 2);
  v_report := v_report || pg_temp.line(v_res = 'Summer (2)|2', 'AC-10 copy names (2) and copies every drink', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select new_collection_id::text from public.copy_shared_collection(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:own_collection%', 'AC-10 owner copy rejected', v_res);

  -- AC-10: the copy is independent of later owner changes.
  insert into public.collection_recipes (collection_id, recipe_id) values (v_coll, v_recipes[7]);
  v_report := v_report || pg_temp.line(
    (select count(*) from public.collection_recipes cr join public.collections c on c.id = cr.collection_id
     where c.user_id = v_b and c.name = 'Summer (2)') = 2,
    'AC-10 copy unchanged after owner adds a drink', 'count');

  -- AC-7, AC-9: reset kills the old token, disable kills both.
  v_old_token := v_token;
  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'reset'));
  v_res := pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_collection(%L)', v_old_token))
    || pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_collection(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res = '01' and v_token <> v_old_token, 'AC-9 reset kills the old link', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select coalesce(public.set_collection_sharing(%L, %L), %L)', v_coll, 'disable', 'null'))
    || '|' || pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_collection(%L)', v_token))
    || '|' || pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_collection_recipes(%L)', v_token))
    || '|' || pg_temp.run_as('authenticated', pg_temp.claims(v_b, true),
    format('select new_collection_id::text from public.copy_shared_collection(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res like 'null|0|0|ERR:P0001:not_found%', 'AC-9 disable kills the link everywhere', v_res);

  v_res := pg_temp.run_as('anon', null, $q$select count(*)::text from public.fetch_shared_collection('not a token')$q$);
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-9 malformed token returns nothing', v_res);

  -- AC-11: the 51st collection and the 201st drink.
  insert into public.collections (user_id, name)
  select v_c, 'Coll ' || g from generate_series(1, 49) g;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c, true),
    $q$insert into public.collections (name) values ('Fiftieth') returning id::text$q$);
  v_full := v_res::uuid;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c, true),
    $q$insert into public.collections (name) values ('Fifty first') returning 'ok'$q$);
  v_report := v_report || pg_temp.line(
    v_res like 'ERR:P0001:collection_limit%' and (select count(*) from public.collections where user_id = v_c) = 50,
    'AC-11 51st collection rejected', v_res);

  insert into public.collection_recipes (collection_id, recipe_id)
  select v_full, unnest(v_recipes[1:200]);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c, true),
    format('insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L) returning %L',
      v_full, v_recipes[201], 'ok'));
  v_report := v_report || pg_temp.line(
    v_res like 'ERR:P0001:collection_recipe_limit%'
      and (select count(*) from public.collection_recipes where collection_id = v_full) = 200,
    'AC-11 201st drink rejected', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_c, true),
    format('insert into public.collection_recipes (collection_id, recipe_id) values (%L, %L) on conflict (collection_id, recipe_id) do nothing returning %L',
      v_full, v_recipes[1], 'ok'));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-4 re adding a drink to a full collection is a no op', v_res);

  -- AC-12: cascades. The recipe FK cascades; deleting the owner kills the link.
  v_report := v_report || pg_temp.line(
    (select confdeltype from pg_constraint where conrelid = 'public.collection_recipes'::regclass
       and confrelid = 'public.recipes'::regclass) = 'c',
    'AC-12 recipe delete cascades to collection_recipes', 'fk');

  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_collection_sharing(%L, %L)', v_coll, 'enable'));
  delete from auth.users where id = v_a;
  v_res := pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_collection(%L)', v_token));
  v_report := v_report || pg_temp.line(
    v_res = '0' and (select count(*) from public.collections where user_id = v_b) = 2,
    'AC-12 owner delete kills the link, copies stay', v_res);

  raise exception 'named_collections_check report:%', v_report;
end;
$check$;

rollback;
