-- Hand run database checks for spec 0089 (party plan sharing with a co
-- host), build plan task 1 (AC-2, AC-6, AC-9, AC-10, AC-11).
-- Paste into the Supabase SQL editor after applying
-- 20261209120000_party_plan_sharing.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, plan, and drink is rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- Spec: docs/specs/0089-party-plan-sharing/index.md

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
  v_b uuid := gen_random_uuid();   -- signed in other user
  v_g uuid := gen_random_uuid();   -- guest
  v_plan uuid;
  v_plan2 uuid;
  v_guest_plan uuid;
  v_recipes uuid[];
  v_ingredient uuid;
  v_res text;
  v_token text;
  v_token2 text;
  v_old_token text;
  v_before timestamptz;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', false, now(), now()),
    (v_g, 'authenticated', 'authenticated', true, now(), now());

  select array_agg(id) into v_recipes
  from (select id from public.recipes where deleted_at is null order by id limit 4) r;
  select id into v_ingredient from public.ingredients order by id limit 1;

  -- AC-10: the owner still creates a plan through the narrowed grants.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.party_plans (name, party_date, guest_count, drinks_per_guest, unit)
       values ('Birthday', '2027-01-15', 20, 2, 'oz') returning id::text$q$);
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-10 owner creates a plan', v_res);
  v_plan := case when v_res like 'ERR:%' then null else v_res::uuid end;

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    $q$insert into public.party_plans (name) values ('Second') returning id::text$q$);
  v_plan2 := case when v_res like 'ERR:%' then null else v_res::uuid end;

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_g, true),
    $q$insert into public.party_plans (name) values ('Guest plan') returning id::text$q$);
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-10 guest still creates a private plan', v_res);
  v_guest_plan := case when v_res like 'ERR:%' then null else v_res::uuid end;

  -- AC-10: header autosave still works.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$update public.party_plans
              set name = 'Birthday bash', party_date = null, guest_count = 30,
                  drinks_per_guest = 3, unit = 'ml'
              where id = %L returning 'ok'$q$, v_plan));
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-10 header autosave', v_res);

  -- AC-10: clients can't write share_token, shared_at, user_id, or timestamps.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.party_plans set share_token = %L where id = %L returning %L',
      repeat('a', 22), v_plan, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 update share_token denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.party_plans set shared_at = now() where id = %L returning %L', v_plan, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 update shared_at denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('update public.party_plans set user_id = %L where id = %L returning %L', v_b, v_plan, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 update user_id denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.party_plans (name, share_token, shared_at) values (%L, %L, now()) returning %L',
      'Spoof', repeat('b', 22), 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 insert share_token denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('insert into public.party_plans (name, user_id) values (%L, %L) returning %L', 'Spoof', v_b, 'ok'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 insert user_id denied', v_res);

  -- AC-10: drink add, edit, and remove still work and still bump updated_at
  -- (the touch trigger now runs as definer).
  v_report := v_report || pg_temp.line(
    (select prosecdef from pg_proc where oid = 'public.party_plan_drinks_touch_plan()'::regprocedure),
    'AC-10 touch trigger is security definer', 'pg_proc');

  -- set_updated_at would overwrite each back dating below with now(), and
  -- now() is fixed for the whole transaction, so "after > before" could never
  -- hold. Switch it off while back dating; the touch trigger under test sets
  -- updated_at itself. Rolled back with everything else.
  alter table public.party_plans disable trigger party_plans_set_updated_at;

  update public.party_plans set updated_at = now() - interval '1 day' where id = v_plan;
  select updated_at into v_before from public.party_plans where id = v_plan;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.party_plan_drinks (plan_id, recipe_id)
              values (%L, %L), (%L, %L), (%L, %L) on conflict do nothing returning 'ok'$q$,
      v_plan, v_recipes[1], v_plan, v_recipes[2], v_plan, v_recipes[3]));
  v_report := v_report || pg_temp.line(
    v_res not like 'ERR:%'
      and (select count(*) from public.party_plan_drinks where plan_id = v_plan) = 3
      and (select updated_at from public.party_plans where id = v_plan) > v_before,
    'AC-10 adding drinks works and bumps updated_at', v_res);

  update public.party_plans set updated_at = now() - interval '1 day' where id = v_plan;
  select updated_at into v_before from public.party_plans where id = v_plan;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$update public.party_plan_drinks
              set servings_override = 12, dilution_level = 'custom', custom_dilution_percent = 18
              where plan_id = %L and recipe_id = %L returning 'ok'$q$, v_plan, v_recipes[1]));
  v_report := v_report || pg_temp.line(
    v_res = 'ok' and (select updated_at from public.party_plans where id = v_plan) > v_before,
    'AC-10 editing a drink works and bumps updated_at', v_res);

  update public.party_plans set updated_at = now() - interval '1 day' where id = v_plan;
  select updated_at into v_before from public.party_plans where id = v_plan;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.party_plan_drinks (plan_id, recipe_id) values (%L, %L) returning 'ok'$q$,
      v_plan, v_recipes[4]));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$delete from public.party_plan_drinks where plan_id = %L and recipe_id = %L returning 'ok'$q$,
      v_plan, v_recipes[4]));
  v_report := v_report || pg_temp.line(
    v_res = 'ok' and (select updated_at from public.party_plans where id = v_plan) > v_before,
    'AC-10 removing a drink works and bumps updated_at', v_res);

  alter table public.party_plans enable trigger party_plans_set_updated_at;

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$insert into public.party_plan_drinks (plan_id, recipe_id) values (%L, %L) returning 'ok'$q$,
      v_plan2, v_recipes[4]));

  -- AC-10: sending to the shopping list still works.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.send_party_list(%L, %L::jsonb)::text', v_plan,
      jsonb_build_array(jsonb_build_object('ingredient_id', v_ingredient, 'amount_ml', 750, 'amount_unit', 'ml'))));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-10 send to shopping list', v_res);

  -- AC-10, AC-11: who may call what.
  v_report := v_report || pg_temp.line(
    not has_function_privilege('anon', 'public.set_party_plan_sharing(uuid, text)', 'execute')
      and not has_function_privilege('anon', 'public.party_plan_id_for_token(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.party_plan_id_for_token(text)', 'execute')
      and not has_function_privilege('authenticated', 'public.party_plan_drinks_touch_plan()', 'execute')
      and has_function_privilege('authenticated', 'public.set_party_plan_sharing(uuid, text)', 'execute')
      and has_function_privilege('anon', 'public.fetch_shared_party_plan(text)', 'execute'),
    'AC-10, AC-11 function grants', 'has_function_privilege');

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_g, true),
    format('select public.set_party_plan_sharing(%L, %L)', v_guest_plan, 'enable'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:sign_in_required%', 'AC-10 guest sharing denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, null),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'enable'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:sign_in_required%', 'AC-10 missing claim denied', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'publish'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:invalid_action%', 'AC-10 invalid action', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'enable'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:P0001:not_found%', 'AC-11 another user gets not_found', v_res);

  -- Enable, idempotent enable.
  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'enable'));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'enable'));
  v_report := v_report || pg_temp.line(
    v_token ~ '^[A-Za-z0-9_-]{22}$' and v_res = v_token
      and (select shared_at is not null from public.party_plans where id = v_plan),
    'AC-1 enable mints a token, enable again keeps it', v_token);

  -- AC-2, AC-11: anon reads the plan; no ids, drinks in order.
  v_res := pg_temp.run_as('anon', null,
    format($q$select format('%%s|%%s|%%s|%%s|%%s|%%s|%%s',
                s.name, s.guest_count, s.drinks_per_guest, s.unit,
                coalesce(s.owned_plan_id::text, 'null'), jsonb_array_length(s.drinks),
                (s.cover_recipe_id is not null)::text)
              from public.fetch_shared_party_plan(%L) s$q$, v_token));
  v_report := v_report || pg_temp.line(
    v_res = 'Birthday bash|30|3|ml|null|3|true', 'AC-2, AC-11 anon reads the plan, no plan id', v_res);

  v_res := pg_temp.run_as('anon', null,
    format('select row_to_json(s)::text from public.fetch_shared_party_plan(%L) s', v_token));
  v_report := v_report || pg_temp.line(
    position(v_a::text in v_res) = 0 and position(v_plan::text in v_res) = 0,
    'AC-11 no user id or plan id in the anon row', 'row_to_json');

  v_res := pg_temp.run_as('anon', null,
    format($q$select (s.drinks -> 0 ->> 'recipe_id') || '|' || (s.drinks -> 0 ->> 'servings_override')
                || '|' || (s.drinks -> 0 ->> 'custom_dilution_percent')
              from public.fetch_shared_party_plan(%L) s$q$, v_token));
  v_report := v_report || pg_temp.line(
    v_res = v_recipes[1]::text || '|12|18', 'AC-2 drink settings come back in plan order', v_res);

  -- AC-9, AC-11: owned_plan_id only for the owner.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select owned_plan_id::text from public.fetch_shared_party_plan(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res = v_plan::text, 'AC-9 owner gets owned_plan_id', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b, false),
    format($q$select coalesce(owned_plan_id::text, 'null') from public.fetch_shared_party_plan(%L)$q$, v_token));
  v_report := v_report || pg_temp.line(v_res = 'null', 'AC-11 another user gets no owned_plan_id', v_res);

  -- AC-11: two shared plans, each token returns only its own drinks.
  v_token2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan2, 'enable'));
  v_res := pg_temp.run_as('anon', null,
    format($q$select jsonb_array_length(s.drinks)::text || '|' || (s.drinks -> 0 ->> 'recipe_id')
              from public.fetch_shared_party_plan(%L) s$q$, v_token2));
  v_report := v_report || pg_temp.line(
    v_res = '1|' || v_recipes[4]::text, 'AC-11 each token returns only its own drinks', v_res);

  -- Empty plan drinks are '[]'.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$delete from public.party_plan_drinks where plan_id = %L returning 'ok'$q$, v_plan2));
  v_res := pg_temp.run_as('anon', null,
    format($q$select s.drinks::text || '|' || coalesce(s.cover_recipe_id::text, 'null')
              from public.fetch_shared_party_plan(%L) s$q$, v_token2));
  v_report := v_report || pg_temp.line(v_res = '[]|null', 'AC-2 a plan with no drinks reads as []', v_res);

  -- AC-1, AC-6: reset kills the old token; disable kills the link; malformed 404s.
  v_old_token := v_token;
  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'reset'));
  v_res := pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_party_plan(%L)', v_old_token))
    || '|' || pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_party_plan(%L)', v_token));
  v_report := v_report || pg_temp.line(
    v_res = '0|1' and v_token <> v_old_token, 'AC-1, AC-6 reset kills the old link', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$select coalesce(public.set_party_plan_sharing(%L, %L), 'null')$q$, v_plan, 'disable'));
  v_res := v_res || '|' || pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_party_plan(%L)', v_token));
  v_report := v_report || pg_temp.line(
    v_res = 'null|0' and (select share_token is null and shared_at is null from public.party_plans where id = v_plan),
    'AC-1, AC-6 disable clears both columns and kills the link', v_res);

  v_res := pg_temp.run_as('anon', null,
    $q$select count(*)::text from public.fetch_shared_party_plan('not a token')$q$);
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-6 malformed token returns nothing', v_res);

  -- AC-11: deleting the plan, or the owner, kills its link.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format($q$delete from public.party_plans where id = %L returning 'ok'$q$, v_plan2));
  v_res := pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_party_plan(%L)', v_token2));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-11 deleting the plan kills its link', v_res);

  v_token := pg_temp.run_as('authenticated', pg_temp.claims(v_a, false),
    format('select public.set_party_plan_sharing(%L, %L)', v_plan, 'enable'));
  delete from auth.users where id = v_a;
  v_res := pg_temp.run_as('anon', null,
    format('select count(*)::text from public.fetch_shared_party_plan(%L)', v_token));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-11 deleting the owner kills the link', v_res);

  raise exception 'party_plan_sharing_check report:%', v_report;
end;
$check$;

rollback;
