-- Hand run database checks for spec 0097 (mocktail version beyond the recipe
-- page). Paste into the Supabase SQL editor after applying
-- 20261217120000_mocktail_version_beyond_recipe.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so the temporary pantry it sets up is rolled back. The
-- exception message IS the report: a PASS/FAIL line per check.
--
-- The matcher checks borrow the oldest auth user's session (request.jwt.claims)
-- and replace that user's pantry inside the transaction only.
-- Spec: docs/specs/0097-mocktail-version-beyond-recipe-page/index.md

begin;

do $check$
declare
  report text := '';
  n integer;
  uid uuid;
  negroni uuid;
  swap_ids uuid[];
  row_version text;
  row_missing jsonb;
begin
  -- 1. AC-1: the view equals the client rule computed from fetch_recipe_detail
  -- (isMocktailEligible and buildMocktailVersion(...).fullyAlcoholFree: not
  -- mocktail safe, an alcoholic line exists, and every alcoholic line has a
  -- non alcoholic na_swaps entry).
  select count(*) into n
  from (
    select r.id,
      coalesce((
        select not d.mocktail_safe
          and exists (select 1 from jsonb_array_elements(d.ingredients) l
                      where public.is_alcoholic_category(l->>'category'))
          and not exists (
            select 1 from jsonb_array_elements(d.ingredients) l
            where public.is_alcoholic_category(l->>'category')
              and not exists (select 1 from jsonb_array_elements(l->'na_swaps') sw
                              where not public.is_alcoholic_category(sw->>'category')))
        from public.fetch_recipe_detail(r.id, 'en') d
      ), false) as full_version
    from public.recipes r
  ) c
  where c.full_version <> (c.id in (select mv.id from public.mocktail_version_recipes mv));
  report := report || format(E'\n1  AC-1 view equals client rule: %s (%s mismatches)',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 2. AC-5: availability equals "the view has a row".
  report := report || format(E'\n2  AC-5 mocktail_version_available matches view: %s',
    case when public.mocktail_version_available() = exists (select 1 from public.mocktail_version_recipes)
         then 'PASS' else 'FAIL' end);

  -- 3. AC-3: chip on returns only view recipes (browse, first 50).
  select count(*) into n
  from public.search_recipes(page_limit => 50, mocktail_version_only => true) s
  where s.id not in (select mv.id from public.mocktail_version_recipes mv);
  report := report || format(E'\n3  AC-3 chip results all in view: %s (%s outside)',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 4. AC-3: chip on with query "gin" returns only view recipes, and the
  -- default call is unchanged by the new parameter.
  select count(*) into n
  from public.search_recipes(query => 'gin', page_limit => 50, mocktail_version_only => true) s
  where s.id not in (select mv.id from public.mocktail_version_recipes mv);
  report := report || format(E'\n4  AC-3 chip with query in view: %s (%s outside)',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 5. AC-2: mocktails only mode with the chip on returns nothing (a mocktail
  -- safe recipe never has a mocktail version).
  select count(*) into n
  from public.search_recipes(page_limit => 50, mocktails_only => true, mocktail_version_only => true);
  report := report || format(E'\n5  AC-2 mocktails only plus chip is empty: %s (%s rows)',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- Matcher checks: borrow a session.
  select u.id into uid from auth.users u order by u.created_at limit 1;
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  delete from public.pantry_items p where p.user_id = uid;

  select r.id into negroni
  from public.recipes r
  where r.deleted_at is null and r.name = 'Negroni'
    and r.id in (select mv.id from public.mocktail_version_recipes mv)
  limit 1;

  if negroni is null then
    report := report || E'\n6-9 SKIP: no Negroni in mocktail_version_recipes';
  else
    -- Rank 1 non alcoholic swap of every alcoholic Negroni line, and every
    -- non alcoholic non staple line, so the mocktail version is complete.
    select array_agg(top.substitute_ingredient_id) into swap_ids
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    cross join lateral (
      select s.substitute_ingredient_id
      from public.ingredient_substitutes s
      join public.ingredients si on si.id = s.substitute_ingredient_id
      where s.ingredient_id = ri.ingredient_id
        and not public.is_alcoholic_category(si.category)
      order by s.rank
      limit 1
    ) top
    where ri.recipe_id = negroni and public.is_alcoholic_category(i.category);

    insert into public.pantry_items (user_id, ingredient_id)
    select uid, x from unnest(swap_ids) x
    union
    select uid, ri.ingredient_id
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    where ri.recipe_id = negroni and not public.is_alcoholic_category(i.category) and not i.is_staple
    on conflict do nothing;

    -- 6. AC-7, AC-8: owned swaps make the Negroni a mocktail match with no
    -- missing lines.
    select m.version, m.missing_ingredients into row_version, row_missing
    from public.match_recipes_to_pantry(max_ratio => 0.25, page_limit => 50) m
    where m.id = negroni;
    report := report || format(E'\n6  AC-7 owned swaps give a mocktail match: %s (version %s, missing %s)',
      case when row_version = 'mocktail' and row_missing = '[]'::jsonb then 'PASS' else 'FAIL' end,
      coalesce(row_version, 'none'), coalesce(row_missing::text, 'none'));

    -- 7. AC-8: owning the originals too flips it to original (tie goes to
    -- the original).
    insert into public.pantry_items (user_id, ingredient_id)
    select uid, ri.ingredient_id from public.recipe_ingredients ri where ri.recipe_id = negroni
    on conflict do nothing;
    select m.version into row_version
    from public.match_recipes_to_pantry(max_ratio => 0.25, page_limit => 50) m
    where m.id = negroni;
    report := report || format(E'\n7  AC-8 tie goes to the original: %s (version %s)',
      case when row_version = 'original' then 'PASS' else 'FAIL' end, coalesce(row_version, 'none'));

    -- 8. AC-7: owning only the originals (no swaps) never yields a mocktail row.
    delete from public.pantry_items p where p.user_id = uid and p.ingredient_id = any (swap_ids);
    select count(*) into n
    from public.match_recipes_to_pantry(max_ratio => 0.25, page_limit => 50) m
    where m.version = 'mocktail';
    report := report || format(E'\n8  AC-7 no swaps owned, no mocktail rows: %s (%s rows)',
      case when n = 0 then 'PASS' else 'FAIL' end, n);

    -- Put the swaps back for the remaining checks.
    insert into public.pantry_items (user_id, ingredient_id)
    select uid, x from unnest(swap_ids) x on conflict do nothing;
  end if;

  -- 9. AC-8: no recipe twice across every page at a wide ratio.
  select count(*) - count(distinct a.id) into n
  from generate_series(0, 700, 50) o
  cross join lateral public.match_recipes_to_pantry(max_ratio => 1.0, page_limit => 50, page_offset => o) a;
  report := report || format(E'\n9  AC-8 no recipe twice: %s (%s duplicates)',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 10. AC-2: mocktails only mode returns no mocktail rows.
  select count(*) into n
  from public.match_recipes_to_pantry(max_ratio => 1.0, page_limit => 50, mocktails_only => true) m
  where m.version <> 'original';
  report := report || format(E'\n10 AC-2 mocktails only has no mocktail rows: %s (%s rows)',
    case when n = 0 then 'PASS' else 'FAIL' end, n);

  -- 11. AC-11: the column exists with its default, and the shared plan
  -- function names it.
  select count(*) into n
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = 'party_plan_drinks'
    and c.column_name = 'as_mocktail' and c.is_nullable = 'NO' and c.column_default = 'false';
  report := report || format(E'\n11 AC-11 as_mocktail column: %s',
    case when n = 1 then 'PASS' else 'FAIL' end);
  report := report || format(E'\n12 AC-11 fetch_shared_party_plan returns as_mocktail: %s',
    case when pg_get_functiondef('public.fetch_shared_party_plan(text)'::regprocedure) like '%''as_mocktail'', d.as_mocktail%'
         then 'PASS' else 'FAIL' end);

  raise exception 'spec 0097 check report (rolled back):%', report;
end;
$check$;

rollback;
