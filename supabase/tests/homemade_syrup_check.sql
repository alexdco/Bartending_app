-- Hand run database checks for spec 0082 (homemade syrup tracker), build plan
-- tasks 2 and 7 (AC-9 to AC-12, AC-18, plus the kind list twin).
-- Paste into the Supabase SQL editor after applying
-- 20261204170000_homemade_syrup_tracker.sql and, for spec 0098 (more syrup
-- kinds: the six kind list, rich on simple and honey, shrub in the admin
-- RPC), 20261219120000_more_syrup_kinds.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, pantry row, batch, and kind tag is rolled
-- back. The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- Spec: docs/specs/0082-homemade-syrup-tracker/index.md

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

create function pg_temp.must(p_res text)
returns text
language sql
as $$
  select case when p_res like 'ERR:%' then format(E'\nFAIL setup step (%s)', p_res) else '' end;
$$;

-- An upsert of one batch as SQL text.
create function pg_temp.batch_sql(p_user uuid, p_ingredient uuid, p_made_on date, p_variant text)
returns text
language sql
as $$
  select format(
    'insert into public.homemade_batches (user_id, ingredient_id, made_on, variant) values (%L, %L, %L, %L) '
    'on conflict (user_id, ingredient_id) do update set made_on = excluded.made_on, variant = excluded.variant',
    p_user, p_ingredient, p_made_on, p_variant);
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_today date := (now() at time zone 'utc')::date;
  v_simple uuid;
  v_grenadine uuid;
  v_untagged uuid;
  v_recipe uuid;
  v_kinds text;
  v_kind text;
  v_rich_ok text;
  v_res text;
begin
  select id into v_simple from public.ingredients where normalized_name = 'simple syrup';
  select id into v_grenadine from public.ingredients where normalized_name = 'grenadine';
  select id into v_untagged from public.ingredients
    where syrup_kind is null and not is_staple and normalized_name = 'vodka';

  -- Twin: the SQL list must equal SYRUP_KINDS' keys, in order.
  select string_agg(m[1], ',' order by ord) into v_kinds
  from regexp_matches(
    (select pg_get_constraintdef(oid) from pg_constraint where conname = 'ingredients_syrup_kind_check'),
    '''([a-z]+)''', 'g') with ordinality as t(m, ord);
  v_report := v_report || pg_temp.line(v_kinds = 'simple,grenadine,honey,orgeat,flavored,shrub',
    'kind list equals SYRUP_KINDS keys', v_kinds);

  v_report := v_report || pg_temp.line(
    (select syrup_kind from public.ingredients where id = v_simple) = 'simple',
    'thin thread tagged Simple Syrup', v_simple::text);
  v_report := v_report || pg_temp.line(
    not has_table_privilege('anon', 'public.homemade_batches', 'select')
      and not has_table_privilege('anon', 'public.homemade_batches', 'insert'),
    'anon has no grant on homemade_batches', 'grants');

  -- Seed. Grenadine is tagged here only (the reviewed seed tags it later).
  update public.ingredients set syrup_kind = 'grenadine' where id = v_grenadine;
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', true, now(), now()),
    (v_b, 'authenticated', 'authenticated', false, now(), now());
  insert into public.pantry_items (user_id, ingredient_id)
  values (v_a, v_simple), (v_a, v_grenadine), (v_a, v_untagged), (v_b, v_simple);

  -- AC-10 happy path and the server's date bounds.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_simple, v_today, 'rich'));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-10 a guest records a rich simple batch today', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_simple, v_today + 1, 'standard'));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-10 one day ahead is allowed (time zone slack)', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_simple, v_today - 366, 'standard'));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-10 366 days back is allowed', v_res);

  -- AC-10 rejections.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_simple, v_today + 2, 'standard'));
  v_report := v_report || pg_temp.line(v_res = 'ERR:23514:invalid_date', 'AC-10 two days ahead rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_simple, v_today - 400, 'standard'));
  v_report := v_report || pg_temp.line(v_res = 'ERR:23514:invalid_date', 'AC-10 400 days back rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_grenadine, v_today, 'rich'));
  v_report := v_report || pg_temp.line(v_res = 'ERR:23514:invalid_variant', 'AC-10 rich on grenadine rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_simple, v_today, 'bogus'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%homemade_batches_variant_check%', 'AC-10 unknown variant rejected by the check', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_untagged, v_today, 'standard'));
  v_report := v_report || pg_temp.line(v_res = 'ERR:23514:not_a_syrup', 'AC-10 untagged ingredient rejected', v_res);

  -- Twin (spec 0098 AC-4): a rich batch succeeds on exactly the kinds whose
  -- SYRUP_KINDS entry has a rich key. The untagged row borrows each kind in
  -- turn and is cleared again after.
  v_rich_ok := '';
  foreach v_kind in array array['simple', 'grenadine', 'honey', 'orgeat', 'flavored', 'shrub'] loop
    update public.ingredients set syrup_kind = v_kind where id = v_untagged;
    delete from public.homemade_batches where user_id = v_a and ingredient_id = v_untagged;
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.batch_sql(v_a, v_untagged, v_today, 'rich'));
    if v_res not like 'ERR:%' then
      v_rich_ok := concat_ws(',', nullif(v_rich_ok, ''), v_kind);
    elsif v_res <> 'ERR:23514:invalid_variant' then
      v_rich_ok := concat_ws(',', nullif(v_rich_ok, ''), v_kind || '=' || v_res);
    end if;
  end loop;
  delete from public.homemade_batches where user_id = v_a and ingredient_id = v_untagged;
  update public.ingredients set syrup_kind = null where id = v_untagged;
  v_report := v_report || pg_temp.line(v_rich_ok = 'simple,honey',
    'spec 0098 AC-4 rich succeeds on exactly simple,honey (others invalid_variant)', v_rich_ok);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b), pg_temp.batch_sql(v_b, v_grenadine, v_today, 'standard'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23503:%', 'AC-10 syrup not in the pantry rejected (FK)', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b), pg_temp.batch_sql(v_a, v_grenadine, v_today, 'standard'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-10 writing another user''s batch rejected (RLS)', v_res);

  -- RLS isolation: B sees, updates, and deletes none of A's rows.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    pg_temp.batch_sql(v_a, v_grenadine, v_today - 3, 'standard')));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select count(*)::text from public.homemade_batches where user_id = %L', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'RLS B selects none of A''s batches', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with u as (update public.homemade_batches set made_on = made_on where user_id = %L returning 1) select count(*)::text from u', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'RLS B updates none of A''s batches', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with d as (delete from public.homemade_batches where user_id = %L returning 1) select count(*)::text from d', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'RLS B deletes none of A''s batches', v_res);

  -- A type only edit on a batch older than the bound succeeds; moving its date
  -- to another too old day does not. The old row is planted with the
  -- validation trigger off (rolled back with everything else).
  alter table public.homemade_batches disable trigger homemade_batches_validate;
  update public.homemade_batches set made_on = v_today - 500, variant = 'standard'
  where user_id = v_a and ingredient_id = v_simple;
  alter table public.homemade_batches enable trigger homemade_batches_validate;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.homemade_batches set variant = ''rich'' where ingredient_id = %L', v_simple));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-10 type only edit on a 500 day old batch succeeds', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.homemade_batches set made_on = %L where ingredient_id = %L', v_today - 499, v_simple));
  v_report := v_report || pg_temp.line(v_res = 'ERR:23514:invalid_date', 'AC-10 moving it to another too old date rejected', v_res);

  -- fetch_pantry_items shape.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    pg_temp.batch_sql(v_a, v_simple, v_today - 100, 'standard')));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select concat_ws(''|'', syrup_kind, made_on, variant) from public.fetch_pantry_items(''en'') where ingredient_id = %L', v_simple));
  v_report := v_report || pg_temp.line(v_res = concat_ws('|', 'simple', v_today - 100, 'standard'), 'fetch_pantry_items returns the batch', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select concat_ws(''|'', coalesce(syrup_kind, ''-''), coalesce(made_on::text, ''-''), coalesce(variant, ''-'')) from public.fetch_pantry_items(''en'') where ingredient_id = %L', v_untagged));
  v_report := v_report || pg_temp.line(v_res = '-|-|-', 'fetch_pantry_items untagged row has null syrup fields', v_res);

  -- AC-9: a syrup 100 days past its window still matches. Pick a recipe whose
  -- ingredients are all non staples we can add, and which uses Simple Syrup.
  select ri.recipe_id into v_recipe
  from public.recipe_ingredients ri
  join public.recipes r on r.id = ri.recipe_id and r.deleted_at is null
  where ri.ingredient_id = v_simple
  group by ri.recipe_id
  order by count(*) asc, ri.recipe_id
  limit 1;
  insert into public.pantry_items (user_id, ingredient_id)
  select v_a, ri.ingredient_id
  from public.recipe_ingredients ri
  join public.ingredients i on i.id = ri.ingredient_id and not i.is_staple
  where ri.recipe_id = v_recipe
  on conflict do nothing;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select count(*)::text from public.match_recipes_to_pantry(0, 500, 0, ''en'') m where m.id = %L', v_recipe));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-9 a past window syrup still counts as owned', coalesce(v_recipe::text, 'no recipe') || ' ' || v_res);

  -- AC-18: clearing the kind hides the batch without deleting it; setting the
  -- kind again brings it back.
  update public.ingredients set syrup_kind = null where id = v_simple;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select concat_ws(''|'', coalesce(syrup_kind, ''-''), coalesce(made_on::text, ''-''), coalesce(variant, ''-'')) from public.fetch_pantry_items(''en'') where ingredient_id = %L', v_simple));
  v_report := v_report || pg_temp.line(
    v_res = '-|-|-' and exists (select 1 from public.homemade_batches where user_id = v_a and ingredient_id = v_simple),
    'AC-18 cleared kind returns null syrup data and keeps the batch', v_res);
  update public.ingredients set syrup_kind = 'simple' where id = v_simple;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select made_on::text from public.fetch_pantry_items(''en'') where ingredient_id = %L', v_simple));
  v_report := v_report || pg_temp.line(v_res = (v_today - 100)::text, 'AC-18 setting the kind again brings the batch back', v_res);

  -- AC-7, AC-11: removing the pantry item removes its batch.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('delete from public.pantry_items where ingredient_id = %L', v_grenadine));
  v_report := v_report || pg_temp.line(
    v_res not like 'ERR:%' and not exists (select 1 from public.homemade_batches where user_id = v_a and ingredient_id = v_grenadine),
    'AC-7 AC-11 pantry remove cascades to the batch', v_res);

  -- AC-12: the admin RPC. B is made an admin; A (a guest) is not.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select public.admin_set_ingredient_syrup_kind(%L, ''honey'')::text', v_untagged));
  v_report := v_report || pg_temp.line(
    v_res = 'ERR:42501:not_admin' and (select syrup_kind from public.ingredients where id = v_untagged) is null,
    'AC-12 a non admin gets not_admin and nothing changes', v_res);
  insert into public.user_preferences (user_id, is_admin) values (v_b, true)
    on conflict (user_id) do update set is_admin = true;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select public.admin_set_ingredient_syrup_kind(%L, ''honey'')::text', v_untagged));
  v_report := v_report || pg_temp.line(
    v_res not like 'ERR:%' and (select syrup_kind from public.ingredients where id = v_untagged) = 'honey',
    'AC-12 an admin sets a kind', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select public.admin_set_ingredient_syrup_kind(%L, null)::text', v_untagged));
  v_report := v_report || pg_temp.line(
    v_res not like 'ERR:%' and (select syrup_kind from public.ingredients where id = v_untagged) is null,
    'AC-12 an admin clears a kind', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select public.admin_set_ingredient_syrup_kind(%L, ''shrub'')::text', v_untagged));
  v_report := v_report || pg_temp.line(
    v_res not like 'ERR:%' and (select syrup_kind from public.ingredients where id = v_untagged) = 'shrub',
    'spec 0098 AC-1 an admin sets shrub', v_res);
  update public.ingredients set syrup_kind = null where id = v_untagged;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select public.admin_set_ingredient_syrup_kind(%L, ''cordial'')::text', v_untagged));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:invalid_kind', 'AC-12 an unknown kind gets invalid_kind', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select public.admin_set_ingredient_syrup_kind(%L, ''honey'')::text', gen_random_uuid()));
  v_report := v_report || pg_temp.line(v_res = 'ERR:P0002:not_found', 'AC-12 an unknown ingredient gets not_found', v_res);
  v_report := v_report || pg_temp.line(
    not has_function_privilege('anon', 'public.admin_set_ingredient_syrup_kind(uuid, text)', 'execute'),
    'AC-12 anon cannot execute the admin RPC', 'grants');

  -- AC-11: deleting the account removes its batches.
  delete from auth.users where id = v_a;
  v_report := v_report || pg_temp.line(not exists (select 1 from public.homemade_batches where user_id = v_a),
    'AC-11 account delete cascades to homemade_batches', 'fk');

  raise exception 'homemade_syrup_check report:%', v_report;
end;
$check$;

rollback;
