-- Hand run database checks for spec 0072 (party planner), build plan task 1
-- (and the RLS and limit tests of task 11).
-- Paste into the Supabase SQL editor after applying
-- 20261130130000_party_planner.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, plan, and shopping list row is rolled
-- back. The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- Not covered here: two truly concurrent inserts (one SQL editor session
-- cannot race itself); the locks in the limit triggers are what serialize them.
-- Spec: docs/specs/0072-party-planner/index.md

begin;

create function pg_temp.run_as(p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', p_claims::text, true);
  execute 'set local role authenticated';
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
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', true);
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
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_plan uuid;
  v_plan_b uuid;
  v_recipes uuid[];
  v_ings uuid[];
  v_res text;
  v_items jsonb;
  v_before timestamptz;
  i int;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', true, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  select array_agg(id) into v_recipes
  from (select id from public.recipes where deleted_at is null order by id limit 7) r;
  select array_agg(id) into v_ings
  from (select id from public.ingredients where not is_staple order by id limit 3) x;

  -- AC-1, AC-16: create with defaults; user_id comes from the session.
  v_res := pg_temp.run_as(pg_temp.claims(v_a),
    $q$insert into public.party_plans (name) values ('Check party')
       returning id::text || '|' || user_id::text || '|' || guest_count || '|' || drinks_per_guest || '|' || unit$q$);
  v_plan := split_part(v_res, '|', 1)::uuid;
  v_report := v_report || pg_temp.line(
    split_part(v_res, '|', 2) = v_a::text and split_part(v_res, '|', 3) = '10'
      and split_part(v_res, '|', 4) = '2' and split_part(v_res, '|', 5) = 'oz',
    'AC-1 create uses session user and defaults 10, 2, oz', v_res);

  -- AC-15: a client cannot create a plan for another user.
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$insert into public.party_plans (name, user_id) values ('Spoof', %L) returning id::text$q$, v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-15 insert with another user_id rejected', v_res);

  -- AC-16: field ranges.
  v_res := pg_temp.run_as(pg_temp.claims(v_a),
    $q$insert into public.party_plans (name, guest_count) values ('Bad', 0) returning id::text$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%guest_count%', 'AC-16 guest_count 0 rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a),
    $q$insert into public.party_plans (name, drinks_per_guest) values ('Bad', 11) returning id::text$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%drinks_per_guest%', 'AC-16 drinks_per_guest 11 rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a),
    $q$insert into public.party_plans (name) values ('   ') returning id::text$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%name_length%', 'AC-16 blank name rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a),
    $q$insert into public.party_plans (name, unit) values ('Bad', 'gal') returning id::text$q$);
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%unit%', 'AC-16 unknown unit rejected', v_res);

  -- AC-3, AC-16: five drinks fit, a repeat is a no op, a sixth is rejected.
  for i in 1..5 loop
    v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
      $q$insert into public.party_plan_drinks (plan_id, recipe_id) values (%L, %L) returning 'ok'$q$,
      v_plan, v_recipes[i]));
  end loop;
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$with ins as (insert into public.party_plan_drinks (plan_id, recipe_id) values (%L, %L)
       on conflict (plan_id, recipe_id) do nothing returning 1) select count(*)::text from ins$q$,
    v_plan, v_recipes[1]));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-3 adding a drink already in a full plan is a no op', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$insert into public.party_plan_drinks (plan_id, recipe_id) values (%L, %L) returning 'ok'$q$,
    v_plan, v_recipes[6]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:party_plan_drink_limit%', 'AC-16 sixth drink rejected', v_res);

  -- AC-5, AC-6, AC-16: override and dilution ranges.
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$update public.party_plan_drinks set servings_override = 501 where plan_id = %L and recipe_id = %L returning 'ok'$q$,
    v_plan, v_recipes[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-16 servings override 501 rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$update public.party_plan_drinks set dilution_level = 'custom' where plan_id = %L and recipe_id = %L returning 'ok'$q$,
    v_plan, v_recipes[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%custom_dilution_pair%', 'AC-16 custom dilution without a percent rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$update public.party_plan_drinks set dilution_level = 'custom', custom_dilution_percent = 51 where plan_id = %L and recipe_id = %L returning 'ok'$q$,
    v_plan, v_recipes[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-16 custom dilution 51 rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$update public.party_plan_drinks set servings_override = 40, dilution_level = 'custom', custom_dilution_percent = 12.5
       where plan_id = %L and recipe_id = %L returning 'ok'$q$,
    v_plan, v_recipes[1]));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-5, AC-6 valid override and custom dilution saved', v_res);

  -- AC-2: a drink change bumps the plan's updated_at. now() is fixed for the
  -- whole transaction, so the plan is backdated with its own updated_at
  -- trigger off (it would reset the value to now()).
  alter table public.party_plans disable trigger party_plans_set_updated_at;
  update public.party_plans set updated_at = now() - interval '1 day' where id = v_plan;
  alter table public.party_plans enable trigger party_plans_set_updated_at;
  select updated_at into v_before from public.party_plans where id = v_plan;
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$delete from public.party_plan_drinks where plan_id = %L and recipe_id = %L returning 'ok'$q$,
    v_plan, v_recipes[5]));
  v_report := v_report || pg_temp.line(
    (select updated_at from public.party_plans where id = v_plan) > v_before,
    'AC-2 removing a drink bumps updated_at', v_res);

  -- AC-15: user B sees and changes nothing of A's.
  v_res := pg_temp.run_as(pg_temp.claims(v_b),
    $q$select (select count(*) from public.party_plans)::text || '|' || (select count(*) from public.party_plan_drinks)::text$q$);
  v_report := v_report || pg_temp.line(v_res = '0|0', 'AC-15 B selects 0 plans and 0 drinks', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$with u as (update public.party_plans set name = 'Hijack' where id = %L returning 1) select count(*)::text from u$q$, v_plan));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B updates 0 of A''s plans', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$with d as (delete from public.party_plan_drinks where plan_id = %L returning 1) select count(*)::text from d$q$, v_plan));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B deletes 0 of A''s drinks', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$insert into public.party_plan_drinks (plan_id, recipe_id) values (%L, %L) returning 'ok'$q$, v_plan, v_recipes[6]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-15 B cannot add a drink to A''s plan', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$select public.send_party_list(%L, '[{"ingredient_id":"%s"}]'::jsonb)::text$q$, v_plan, v_ings[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0002:%', 'AC-15 B cannot send with A''s plan', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$insert into public.shopping_list_items (user_id, ingredient_id, party_plan_id) values (%L, %L, %L) returning 'ok'$q$,
    v_b, v_ings[1], v_plan));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-15 B cannot link a list row to A''s plan', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$with u as (update public.party_plan_drinks set servings_override = 7 where plan_id = %L returning 1) select count(*)::text from u$q$, v_plan));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B updates 0 of A''s drinks', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$with d as (delete from public.party_plans where id = %L returning 1) select count(*)::text from d$q$, v_plan));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B deletes 0 of A''s plans', v_res);
  -- The new UPDATE policy's WITH CHECK: B's own row cannot be pointed at A's plan.
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$insert into public.shopping_list_items (user_id, ingredient_id) values (%L, %L) returning 'ok'$q$,
    v_b, v_ings[2]));
  v_res := pg_temp.run_as(pg_temp.claims(v_b), format(
    $q$update public.shopping_list_items set party_plan_id = %L where ingredient_id = %L returning 'ok'$q$,
    v_plan, v_ings[2]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-15 B cannot update its own row to link A''s plan', v_res);

  -- AC-13: a hard deleted recipe disappears from every plan (cascade). Run as
  -- the owner; a catalog foreign key elsewhere that blocks the delete shows as
  -- an ERR line instead of aborting the report. The rollback undoes it.
  begin
    delete from public.recipes where id = v_recipes[2];
    v_res := (select count(*)::text from public.party_plan_drinks where recipe_id = v_recipes[2]);
  exception when others then
    v_res := 'ERR:' || sqlstate || ':' || sqlerrm;
  end;
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-13 deleting a recipe removes it from the plan', v_res);

  -- AC-10: send validation, nothing written on error.
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, '[]'::jsonb)::text$q$, v_plan));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 empty array rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, '[{"ingredient_id":"%s"},{"ingredient_id":"%s"}]'::jsonb)::text$q$,
    v_plan, v_ings[1], v_ings[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 duplicate ingredient rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, '[{"ingredient_id":"%s","count":120}]'::jsonb)::text$q$, v_plan, v_ings[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 count without count_unit rejected', v_res);
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, '[{"ingredient_id":"%s","bottle_ml":750}]'::jsonb)::text$q$, v_plan, v_ings[1]));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-10 bottle without amount rejected', v_res);
  v_report := v_report || pg_temp.line(
    not exists (select 1 from public.shopping_list_items where user_id = v_a),
    'AC-10 failed sends wrote nothing', 'rows for A');

  -- AC-10: a hand added row gains a quantity; replace, never sum.
  perform pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$insert into public.shopping_list_items (user_id, ingredient_id) values (%L, %L) returning 'ok'$q$, v_a, v_ings[2]));
  v_items := jsonb_build_array(
    jsonb_build_object('ingredient_id', v_ings[1], 'amount_ml', 1600, 'amount_unit', 'oz', 'bottle_ml', 750),
    jsonb_build_object('ingredient_id', v_ings[2], 'count', 120, 'count_unit', 'dash'),
    jsonb_build_object('ingredient_id', v_ings[3]));
  v_res := pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, %L::jsonb)::text$q$, v_plan, v_items));
  v_res := v_res || '|' || pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, %L::jsonb)::text$q$, v_plan, v_items));
  v_report := v_report || pg_temp.line(v_res = '3|3', 'AC-10 send returns rows written, twice', v_res);
  v_report := v_report || pg_temp.line(
    (select amount_ml from public.shopping_list_items where user_id = v_a and ingredient_id = v_ings[1]) = 1600
      and (select count from public.shopping_list_items where user_id = v_a and ingredient_id = v_ings[2]) = 120
      and (select count(*) from public.shopping_list_items where user_id = v_a and party_plan_id = v_plan) = 3,
    'AC-10 re-send replaces (1600 ml, 120 dashes), hand added row linked', 'quantities');

  -- AC-10: an "as needed" re-send clears an old quantity.
  perform pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$select public.send_party_list(%L, '[{"ingredient_id":"%s"}]'::jsonb)::text$q$, v_plan, v_ings[1]));
  v_report := v_report || pg_temp.line(
    (select amount_ml is null and bottle_ml is null from public.shopping_list_items
     where user_id = v_a and ingredient_id = v_ings[1]),
    'AC-10 as needed re-send clears the quantity', 'amount_ml');

  -- AC-11: the read function returns the quantity and plan name.
  v_res := pg_temp.run_as(pg_temp.claims(v_a),
    $q$select string_agg(coalesce(count::text, '-') || ':' || coalesce(count_unit, '-') || ':' || coalesce(party_plan_name, '-'), ',')
       from public.fetch_shopping_list_items('en', false) where count is not null$q$);
  v_report := v_report || pg_temp.line(v_res = '120:dash:Check party', 'AC-11 fetch returns count, unit, plan name', v_res);

  -- AC-2, AC-11: deleting the plan keeps rows and clears the link.
  perform pg_temp.run_as(pg_temp.claims(v_a), format(
    $q$delete from public.party_plans where id = %L returning 'ok'$q$, v_plan));
  v_report := v_report || pg_temp.line(
    (select count(*) from public.party_plan_drinks where plan_id = v_plan) = 0
      and (select count(*) from public.shopping_list_items where user_id = v_a and party_plan_id is null) = 3
      and (select count from public.shopping_list_items where user_id = v_a and ingredient_id = v_ings[2]) = 120,
    'AC-2 plan delete cascades drinks, keeps list rows and quantity, clears the link', 'rows');

  -- AC-16: the 51st plan is rejected.
  for i in 1..50 loop
    perform pg_temp.run_as(pg_temp.claims(v_b), format(
      $q$insert into public.party_plans (name) values (%L) returning 'ok'$q$, 'Plan ' || i));
  end loop;
  v_res := pg_temp.run_as(pg_temp.claims(v_b),
    $q$insert into public.party_plans (name) values ('Plan 51') returning 'ok'$q$);
  v_report := v_report || pg_temp.line(
    v_res like 'ERR:P0001:party_plan_limit%' and (select count(*) from public.party_plans where user_id = v_b) = 50,
    'AC-16 51st plan rejected', v_res);

  -- AC-15: send_party_list cannot be called by a session without a user.
  v_report := v_report || pg_temp.line(
    not has_function_privilege('anon', 'public.send_party_list(uuid, jsonb)', 'execute'),
    'AC-15 anon has no execute on send_party_list', 'privilege');

  raise exception 'party_planner_check report:%', v_report;
end;
$check$;

rollback;
