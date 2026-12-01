-- Hand run database checks for spec 0076 build plan task 2 (AC-13, AC-14).
-- Paste into the Supabase SQL editor after applying
-- 20261201140000_make_it_mocktail.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so anything it writes is rolled back. The exception message IS
-- the report: one PASS/FAIL line per check.
-- Spec: docs/specs/0076-make-it-mocktail/index.md

begin;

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

create function pg_temp.try_sql(p_sql text)
returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlerrm;
end;
$$;

do $$
declare
  v_report text := '';
  v_count integer;
  v_gin uuid;
  v_na_gin uuid;
  v_negroni uuid;
  v_lines jsonb;
  v_res text;
begin
  -- AC-13: the twelve ingredients, other, not staple, allergens null.
  select count(*) into v_count
  from public.ingredients
  where name in (
      'Non alcoholic gin', 'Non alcoholic whiskey', 'Non alcoholic white rum',
      'Non alcoholic dark rum', 'Non alcoholic tequila', 'Non alcoholic bitter aperitif',
      'Non alcoholic sweet vermouth', 'Non alcoholic dry vermouth',
      'Non alcoholic orange liqueur', 'Non alcoholic sparkling wine',
      'Non alcoholic beer', 'Non alcoholic aromatic bitters'
    )
    and category = 'other' and is_staple = false and allergens is null;
  v_report := v_report || format(E'\n%s twelve non alcoholic ingredients (found %s)',
    case when v_count = 12 then 'PASS' else 'FAIL' end, v_count);

  -- AC-13: no recipe line has a null category.
  select count(distinct i.id) into v_count
  from public.ingredients i
  join public.recipe_ingredients ri on ri.ingredient_id = i.id
  where i.category is null;
  v_report := v_report || format(E'\n%s no null category ingredient used by a recipe (found %s)',
    case when v_count = 0 then 'PASS' else 'FAIL' end, v_count);

  -- AC-13: no alcoholic ingredient is marked reviewed with zero swap rows.
  select count(*) into v_count
  from public.ingredients i
  where i.substitutes_reviewed_at is not null
    and public.is_alcoholic_category(i.category)
    and not exists (select 1 from public.ingredient_substitutes s where s.ingredient_id = i.id);
  v_report := v_report || format(E'\n%s no stale "no good swap" review (found %s)',
    case when v_count = 0 then 'PASS' else 'FAIL' end, v_count);

  select id into v_gin from public.ingredients where name = 'Gin';
  select id into v_na_gin from public.ingredients where name = 'Non alcoholic gin';

  -- AC-14: rank 9 is rejected, rank 8 is accepted.
  v_res := pg_temp.try_sql(format(
    'insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank) values (%L, %L, 9)',
    v_na_gin, v_gin));
  v_report := v_report || format(E'\n%s rank 9 rejected (%s)',
    case when v_res like '%ingredient_substitutes_rank_check%' then 'PASS' else 'FAIL' end, v_res);

  v_res := pg_temp.try_sql(format(
    'insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank) values (%L, %L, 8)',
    v_na_gin, v_gin));
  v_report := v_report || format(E'\n%s rank 8 accepted (%s)',
    case when v_res = 'ok' then 'PASS' else 'FAIL' end, v_res);

  -- AC-14: an authenticated client cannot write swaps.
  v_res := pg_temp.try_as('authenticated',
    jsonb_build_object('sub', gen_random_uuid(), 'role', 'authenticated'),
    format(
      'insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank) values (%L, %L, 7)',
      v_gin, v_na_gin));
  v_report := v_report || format(E'\n%s authenticated insert rejected (%s)',
    case when v_res <> 'ok' then 'PASS' else 'FAIL' end, v_res);

  -- AC-14: over the whole catalog, no na_swaps entry is alcoholic, no list is
  -- longer than 3, and non alcoholic lines carry [] and false.
  select count(*) into v_count
  from public.recipes r
  cross join lateral public.fetch_recipe_detail(r.id, 'en') d
  cross join lateral jsonb_array_elements(d.ingredients) line
  cross join lateral jsonb_array_elements(line -> 'na_swaps') swap
  where r.deleted_at is null
    and public.is_alcoholic_category(swap ->> 'category');
  v_report := v_report || format(E'\n%s no alcoholic substitute in na_swaps (found %s)',
    case when v_count = 0 then 'PASS' else 'FAIL' end, v_count);

  select count(*) into v_count
  from public.recipes r
  cross join lateral public.fetch_recipe_detail(r.id, 'en') d
  cross join lateral jsonb_array_elements(d.ingredients) line
  where r.deleted_at is null
    and (
      jsonb_array_length(line -> 'na_swaps') > 3
      or (
        not public.is_alcoholic_category(line ->> 'category')
        and (jsonb_array_length(line -> 'na_swaps') > 0 or (line ->> 'swaps_reviewed')::boolean)
      )
    );
  v_report := v_report || format(E'\n%s na_swaps capped at 3, empty and unreviewed on non alcoholic lines (found %s)',
    case when v_count = 0 then 'PASS' else 'FAIL' end, v_count);

  -- Tracer thread: the Negroni has a swap on each of its three lines.
  select id into v_negroni from public.recipes
  where name = 'Negroni' and deleted_at is null
  order by created_at limit 1;
  select d.ingredients into v_lines from public.fetch_recipe_detail(v_negroni, 'en') d;
  select count(*) into v_count
  from jsonb_array_elements(v_lines) line
  where jsonb_array_length(line -> 'na_swaps') >= 1;
  v_report := v_report || format(E'\n%s Negroni lines with a non alcoholic swap (found %s of 3)',
    case when v_count = 3 then 'PASS' else 'FAIL' end, v_count);

  raise exception 'make it a mocktail checks:%', v_report;
end;
$$;

rollback;
