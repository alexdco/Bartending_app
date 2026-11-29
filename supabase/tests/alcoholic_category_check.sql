-- Hand run database checks for spec 0066 (wine, beer, and sake ingredient
-- category). Paste into the Supabase SQL editor after applying
-- 20261128120000_alcoholic_category.sql.
-- Spec: docs/specs/0066-wine-beer-sake-category/index.md
--
-- Part 1 is the read only check (AC-9). Select it alone and run it to see the
-- rows: it must return none once the reviewed reclassification is applied.
-- Null rows are left out on purpose, since they already count as alcohol;
-- AC-10 covers them. A pattern cannot catch every brand name, so for the
-- review also scan every 'other' row by eye (the commented query below it).
--
-- Part 2 runs inside begin ... rollback. The DO block always ends by raising
-- an exception, so everything it seeds is rolled back. The exception message
-- IS the report: a PASS/FAIL line per check.
--
-- The truth table here is the same one as in
-- packages/shared/src/ingredientCategory.test.ts (AC-2). Keep them identical.

-- Part 1: read only check (AC-9) -----------------------------------------------
select id, name, category
from public.ingredients
where name ~* '\m(wine|champagne|prosecco|cava|beer|lager|ale|stout|porter|cider|sake|mead|sherry|port|vermouth|lillet|madeira|marsala|bitters|guinness|corona)\M'
  and name !~* '(ginger beer|ginger ale|root beer|non[ -]?alcoholic|alcohol[ -]free|0\.0|vinegar)'
  and category is not null
  and not public.is_alcoholic_category(category)
order by name;

-- Every 'other' row, for the by eye review (build plan step 5):
-- select id, name, normalized_name from public.ingredients where category = 'other' order by name;

-- Part 2: report ------------------------------------------------------------------
begin;

do $check$
declare
  v_report text := '';
  v_ok boolean;
  v_n integer;
  v_names text;
  v_user uuid := gen_random_uuid();
  v_bar uuid;
  v_bubbly uuid;
  v_unsorted uuid;
  v_soda uuid;
  v_base_bubbly uuid;
  v_base_clean uuid;
  v_house jsonb;
begin
  -- 1. Truth table (AC-2): the same seven inputs and results as the vitest.
  select bool_and(public.is_alcoholic_category(t.category) = t.expected) into v_ok
  from (values
    ('spirit', true),
    ('liqueur', true),
    ('wine_beer', true),
    ('citrus', false),
    ('other', false),
    (null, true),
    ('unknown_x', true)
  ) as t(category, expected);
  v_report := v_report || format(E'\n%s is_alcoholic_category truth table AC-2',
    case when v_ok then 'PASS' else 'FAIL' end);

  -- 2. Constraint (AC-1): wine_beer is allowed, anything else new is not.
  v_ok := (
    select pg_get_constraintdef(c.oid) like '%wine_beer%'
    from pg_constraint c
    where c.conrelid = 'public.ingredients'::regclass and c.conname = 'ingredients_category_check'
  );
  begin
    insert into public.ingredients (name, category) values ('Chk0066 Bad', 'beer');
    v_ok := false;
  exception when check_violation then
    null;
  end;
  v_report := v_report || format(E'\n%s category constraint allows wine_beer and rejects other values AC-1',
    case when coalesce(v_ok, false) then 'PASS' else 'FAIL' end);

  -- 3. Tracer row: the ingredient named exactly Champagne is wine_beer.
  select count(*) = 1 into v_ok
  from public.ingredients
  where id = 'a8d283b2-46d4-4aa4-bbcc-8b141256202b' and category = 'wine_beer';
  v_report := v_report || format(E'\n%s tracer Champagne row is wine_beer',
    case when v_ok then 'PASS' else 'FAIL' end);

  -- 4. Read only check (AC-9), counted here too so the report shows it.
  select count(*), string_agg(name || ' (' || category || ')', ', ' order by name)
  into v_n, v_names
  from public.ingredients
  where name ~* '\m(wine|champagne|prosecco|cava|beer|lager|ale|stout|porter|cider|sake|mead|sherry|port|vermouth|lillet|madeira|marsala|bitters|guinness|corona)\M'
    and name !~* '(ginger beer|ginger ale|root beer|non[ -]?alcoholic|alcohol[ -]free|0\.0|vinegar)'
    and category is not null
    and not public.is_alcoholic_category(category);
  v_report := v_report || format(E'\n%s read only check finds %s suspect rows%s AC-9',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n,
    case when v_n > 0 then ': ' || v_names else '' end);

  -- 5. Grants: every role that reads the views can call the helper.
  select bool_and(has_function_privilege(r, 'public.is_alcoholic_category(text)', 'execute'))
  into v_ok
  from unnest(array['anon', 'authenticated', 'service_role']) as r;
  v_report := v_report || format(E'\n%s anon, authenticated, and service_role can call the helper',
    case when v_ok then 'PASS' else 'FAIL' end);

  -- 6. House recipe alcohol_free (AC-5), seeded and rolled back.
  insert into public.ingredients (name, category) values ('Chk0066 Bubbly', 'wine_beer')
    returning id into v_bubbly;
  insert into public.ingredients (name) values ('Chk0066 Unsorted') returning id into v_unsorted;
  insert into public.ingredients (name, category) values ('Chk0066 Soda', 'other')
    returning id into v_soda;
  insert into public.recipes (name, instructions, source_id, alcoholic_status)
    values ('Chk0066 Mislabeled Mimosa', 'x', 'chk0066-1', 'non_alcoholic')
    returning id into v_base_bubbly;
  insert into public.recipes (name, instructions, source_id, alcoholic_status)
    values ('Chk0066 Clean Spritz', 'x', 'chk0066-2', 'non_alcoholic')
    returning id into v_base_clean;
  insert into public.recipe_ingredients (recipe_id, ingredient_id, sort_order) values
    (v_base_bubbly, v_bubbly, 1),
    (v_base_clean, v_soda, 1);

  insert into auth.users (id, email, aud, role)
    values (v_user, 'chk0066-' || v_user || '@example.invalid', 'authenticated', 'authenticated');
  insert into public.bars (name, created_by) values ('Chk0066 bar', v_user) returning id into v_bar;
  insert into public.bar_members (bar_id, user_id, role) values (v_bar, v_user, 'owner');
  insert into public.bar_recipes (bar_id, name, created_by, base_recipe_id) values
    (v_bar, 'A based on mislabeled', v_user, v_base_bubbly),
    (v_bar, 'B based on clean', v_user, v_base_clean),
    (v_bar, 'C standalone wine', v_user, null),
    (v_bar, 'D standalone unsorted', v_user, null),
    (v_bar, 'E standalone soda', v_user, null),
    (v_bar, 'F standalone empty', v_user, null);
  insert into public.bar_recipe_ingredients (bar_recipe_id, ingredient_id, amount_value, amount_unit)
    select br.id, x.ingredient_id, 1, 'oz'
    from public.bar_recipes br
    join (values
      ('C standalone wine', v_bubbly),
      ('D standalone unsorted', v_unsorted),
      ('E standalone soda', v_soda)
    ) as x(name, ingredient_id) on x.name = br.name
    where br.bar_id = v_bar;

  perform set_config('request.jwt.claims',
    jsonb_build_object('sub', v_user, 'role', 'authenticated', 'is_anonymous', false)::text, true);
  select s.house_recipes into v_house from public.fetch_bar_service_data(v_bar) s;

  -- house_recipes is ordered by name, so A to F.
  v_ok := (v_house -> 0 ->> 'alcohol_free')::boolean = false
    and (v_house -> 1 ->> 'alcohol_free')::boolean = true;
  v_report := v_report || format(E'\n%s based house recipe follows mocktail_safe_recipes (mislabeled champagne base is not alcohol free) AC-5',
    case when v_ok then 'PASS' else 'FAIL' end);

  v_ok := (v_house -> 2 ->> 'alcohol_free')::boolean = false
    and (v_house -> 3 ->> 'alcohol_free')::boolean = false
    and (v_house -> 4 ->> 'alcohol_free')::boolean = true
    and (v_house -> 5 ->> 'alcohol_free')::boolean = true;
  v_report := v_report || format(E'\n%s standalone house recipe: wine and null are not alcohol free, soda and empty are AC-5',
    case when v_ok then 'PASS' else 'FAIL' end);

  raise exception E'alcoholic category check report (rolled back):%', v_report;
end;
$check$;

rollback;
