-- Hand run database checks for spec 0093 (dismiss an unlock suggestion),
-- build tasks 1, 2 and 8. Paste into the Supabase SQL editor after applying
-- 20261214120000_unlock_dismissals.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user, pantry row and dismissal is rolled back.
-- The exception message IS the report: a PASS/FAIL line per check.
-- User A's pantry is a copy of the test account's pantry
-- (test@bartendingapp.dev), else the 15 most used non staple ingredients.
-- Spec: docs/specs/0093-dismiss-unlock-suggestion/index.md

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
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

create function pg_temp.must(p_res text)
returns text
language sql
as $$
  select case when p_res like 'ERR:%' then format(E'\nFAIL setup step (%s)', p_res) else '' end;
$$;

-- The ranking as text, one "id:count:previews" entry per row, in order,
-- for rows p_from to p_to.
create function pg_temp.rank_sql(p_mocktails boolean, p_from int, p_to int)
returns text
language sql
as $$
  select format(
    'select coalesce(string_agg(x.ingredient_id::text || '':'' || x.unlock_count || '':'' || x.preview_recipes::text, '';'' order by x.ord), '''') from public.rank_unlock_ingredients(20, ''en'', %L) with ordinality x(ingredient_id, name, unlock_count, on_shopping_list, preview_recipes, ord) where x.ord between %s and %s',
    p_mocktails, p_from, p_to);
$$;

-- Build task 8 (AC-11): one md5 over drink ideas, recommendations, and the
-- starter kit, each in its own output order, so any change shows up.
create function pg_temp.others_sql()
returns text
language sql
as $$
  select 'select md5('
    || '(select coalesce(json_agg(m)::text, '''') from public.match_recipes_to_pantry(1.0, 500, 0, ''en'', false) m)'
    || ' || ''#'' || (select coalesce(json_agg(r)::text, '''') from public.recommend_recipes(''{}''::uuid[], null, 100, 0, ''en'', false) r)'
    || ' || ''#'' || public.starter_kit_catalog(''en'', false)::text)';
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_test uuid;
  v_top uuid;
  v_top_count int;
  v_staple uuid;
  v_alcoholic uuid;
  v_before text;
  v_res text;
  v_res2 text;
  v_others text;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  select id into v_test from auth.users where email = 'test@bartendingapp.dev';
  if v_test is not null and exists (select 1 from public.pantry_items where user_id = v_test) then
    insert into public.pantry_items (user_id, ingredient_id)
    select v_a, ingredient_id from public.pantry_items where user_id = v_test;
  else
    insert into public.pantry_items (user_id, ingredient_id)
    select v_a, ri.ingredient_id
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    where not i.is_staple
    group by ri.ingredient_id
    order by count(*) desc
    limit 15;
  end if;

  -- AC-15: no session is refused.
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.list_unlock_dismissals()');
  v_report := v_report || pg_temp.line(v_res like 'ERR:28000:%', 'AC-15 list_unlock_dismissals raises 28000 with no session', v_res);

  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.rank_unlock_ingredients()');
  v_report := v_report || pg_temp.line(v_res like 'ERR:28000:%', 'AC-15 rank_unlock_ingredients still raises 28000 with no session', v_res);

  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.unlock_dismissals');
  v_report := v_report || pg_temp.line(v_res like 'ERR:%', 'AC-15 anon cannot read unlock_dismissals', v_res);

  -- Build task 2: the two copies of the counting rules agree, both modes.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.rank_unlock_ingredients(20, ''en'', false) r where r.unlock_count is distinct from (select count(distinct p.recipe_id)::integer from public.unlock_recipe_pairs(false) p where p.ingredient_id = r.ingredient_id)');
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.rank_unlock_ingredients(20, ''en'', true) r where r.unlock_count is distinct from (select count(distinct p.recipe_id)::integer from public.unlock_recipe_pairs(true) p where p.ingredient_id = r.ingredient_id)');
  v_report := v_report || pg_temp.line(v_res = '0' and v_res2 = '0', 'task 2 unlock_recipe_pairs counts match the ranking (all, mocktails)', v_res || '/' || v_res2);

  v_before := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rank_sql(false, 1, 20));
  v_report := v_report || pg_temp.line(v_before <> '' and v_before not like 'ERR:%', 'setup A has a ranking', left(v_before, 60));

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select x.ingredient_id::text || ''|'' || x.unlock_count from public.rank_unlock_ingredients(1, ''en'', false) x');
  v_top := split_part(v_res, '|', 1)::uuid;
  v_top_count := split_part(v_res, '|', 2)::int;

  -- AC-2: hide the top row; a second insert stores no second row.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('insert into public.unlock_dismissals (user_id, ingredient_id) values (%L, %L)', v_a, v_top)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('insert into public.unlock_dismissals (user_id, ingredient_id) values (%L, %L) on conflict (user_id, ingredient_id) do nothing', v_a, v_top));
  v_report := v_report || pg_temp.line(v_res = 'ok' and (select count(*) from public.unlock_dismissals where user_id = v_a) = 1,
    'AC-2 a double hide stores one dismissal', v_res);

  -- AC-5: the hidden row is gone, the rest keep order, counts and previews,
  -- and the limit is applied after the filter.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rank_sql(false, 1, 19));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rank_sql(false, 1, 20));
  v_report := v_report || pg_temp.line(
    v_res = coalesce(nullif(substr(v_before, length(split_part(v_before, ';', 1)) + 2), ''), ''),
    'AC-5 remaining rows unchanged after hiding the top row', left(v_res, 60));
  v_report := v_report || pg_temp.line(position(v_top::text in v_res2) = 0, 'AC-5 the dismissed ingredient never ranks', v_top::text);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.rank_unlock_ingredients(20, ''en'', false)');
  v_report := v_report || pg_temp.line(v_res::int <= 20, 'AC-5 still at most 20 rows', v_res);

  -- AC-8: the hidden list shows it with today's count.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select string_agg(ingredient_id::text || ''|'' || coalesce(unlock_count::text, ''null''), '','') from public.list_unlock_dismissals(''en'', false)');
  v_report := v_report || pg_temp.line(v_res = v_top::text || '|' || v_top_count, 'AC-8 hidden list has the entry with its count', v_res);

  -- AC-8: a staple dismissal is stored but never listed.
  select id into v_staple from public.ingredients where is_staple limit 1;
  if v_staple is not null then
    v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      format('insert into public.unlock_dismissals (user_id, ingredient_id) values (%L, %L)', v_a, v_staple)));
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), 'select count(*)::text from public.list_unlock_dismissals()');
    v_report := v_report || pg_temp.line(v_res = '1', 'AC-8 staples are left out of the hidden list', v_res);
  end if;

  -- AC-8: in mocktails mode an alcoholic dismissal is not listed.
  select i.id into v_alcoholic
  from public.ingredients i
  where not i.is_staple
    and i.id not in (select v.id from public.mocktail_visible_ingredients v)
    and i.id <> v_top
  limit 1;
  if v_alcoholic is not null then
    -- now() is fixed for the whole transaction, so backdate the earlier
    -- dismissals; otherwise every created_at ties and name order decides.
    update public.unlock_dismissals set created_at = now() - interval '1 minute' where user_id = v_a;
    v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      format('insert into public.unlock_dismissals (user_id, ingredient_id) values (%L, %L)', v_a, v_alcoholic)));
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      format('select count(*)::text from public.list_unlock_dismissals(''en'', true) where ingredient_id = %L', v_alcoholic));
    v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      format('select count(*)::text from public.list_unlock_dismissals(''en'', false) where ingredient_id = %L', v_alcoholic));
    v_report := v_report || pg_temp.line(v_res = '0' and v_res2 = '1', 'AC-8 mocktails mode hides alcoholic entries', v_res || '/' || v_res2);
    v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
      'select string_agg(ingredient_id::text, '','') from public.list_unlock_dismissals()');
    v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = v_alcoholic::text, 'AC-8 most recently hidden first', left(v_res, 40));
  end if;

  -- AC-15: B cannot see, add for, change or remove A's dismissals.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select count(*)::text from public.unlock_dismissals where user_id = %L', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B cannot select A''s dismissals', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.unlock_dismissals (user_id, ingredient_id) values (%L, %L)', v_a, v_staple));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-15 B cannot insert a dismissal for A', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with d as (delete from public.unlock_dismissals where user_id = %L returning 1) select count(*)::text from d', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B cannot delete A''s dismissals', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('with u as (update public.unlock_dismissals set created_at = now() where user_id = %L returning 1) select count(*)::text from u', v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:%' or v_res = '0', 'no update path, even for the owner', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b), 'select count(*)::text from public.list_unlock_dismissals()');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-15 B''s hidden list is empty', v_res);

  -- AC-11: owning the ingredient leaves the dismissal in place.
  insert into public.pantry_items (user_id, ingredient_id) values (v_a, v_top) on conflict do nothing;
  delete from public.pantry_items where user_id = v_a and ingredient_id = v_top;
  v_report := v_report || pg_temp.line(exists (select 1 from public.unlock_dismissals where user_id = v_a and ingredient_id = v_top),
    'AC-11 a pantry add and remove leaves the dismissal', 'row kept');

  -- AC-11, build task 8: drink ideas, recommendations, and the starter kit
  -- read the same with A's dismissals present as with none (compared below).
  v_others := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.others_sql());
  v_report := v_report || pg_temp.must(v_others);

  -- AC-4, AC-9: restoring brings the ranking back exactly.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('delete from public.unlock_dismissals where user_id = %L', v_a)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.rank_sql(false, 1, 20));
  v_report := v_report || pg_temp.line(v_res = v_before, 'AC-4 restore returns the ranking to its original output', left(v_res, 40));

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.others_sql());
  v_report := v_report || pg_temp.line(v_res = v_others and v_res not like 'ERR:%',
    'AC-11 drink ideas, recommendations, and starter kit unchanged by dismissals', v_res);

  -- AC-6: deleting the user removes the dismissals.
  insert into public.unlock_dismissals (user_id, ingredient_id) values (v_b, v_top);
  delete from auth.users where id = v_b;
  v_report := v_report || pg_temp.line(not exists (select 1 from public.unlock_dismissals where user_id = v_b),
    'AC-6 user delete cascades to unlock_dismissals', 'fk');

  raise exception 'unlock_dismissals_check report:%', v_report;
end;
$check$;

rollback;
