-- Hand run check for spec 0106 (starter kit budget tier), AC-3 and AC-4.
-- Paste into the Supabase SQL editor after running apply-ingredient-price-tiers.
-- Parts 1 and 2 are read only selects. Part 3 runs inside begin and rollback,
-- so nothing it writes persists.
-- Spec: docs/specs/0106-starter-kit-budget-tier/index.md
--
-- Run each part on its own (select it, then run) to see its rows.

-- Part 1 (AC-4): bar kit coverage. unpriced_count must be 0 after the review pass.
select
  count(*) filter (where e ->> 'price_tier' is null) as unpriced_count,
  count(*) as bar_kit_ingredients
from jsonb_array_elements(public.starter_kit_catalog('en', false) -> 'ingredients') as e;

-- Part 2 (AC-4): the unpriced bar kit ingredients, if any. Expected empty.
select e ->> 'id' as id, e ->> 'base_name' as name, i.category, i.is_staple
from jsonb_array_elements(public.starter_kit_catalog('en', false) -> 'ingredients') as e
join public.ingredients i on i.id = (e ->> 'id')::uuid
where e ->> 'price_tier' is null
order by e ->> 'base_name';

-- Part 3 (AC-3): apply_ingredient_price_tiers rules. Raises one report as an
-- exception ending in ALL PASS or listing each FAIL; the rollback undoes it all.
begin;

do $$
declare
  v_report text := '';
  v_fail boolean := false;
  v_staple uuid;
  v_non_alcoholic uuid;
  v_unpriced uuid;
  v_priced uuid;
  v_priced_tier text;
  v_result jsonb;
  v_state text;
begin
  select id into v_staple from public.ingredients where is_staple limit 1;
  select id into v_non_alcoholic
    from public.ingredients
    where not is_staple and not public.is_alcoholic_category(category)
    limit 1;
  -- Two non staple alcoholic rows: one made unpriced, one priced, for the test.
  select id into v_unpriced
    from public.ingredients
    where not is_staple and public.is_alcoholic_category(category)
    order by id limit 1;
  select id into v_priced
    from public.ingredients
    where not is_staple and public.is_alcoholic_category(category) and id <> v_unpriced
    order by id limit 1;
  update public.ingredients set price_tier = null where id = v_unpriced;
  update public.ingredients set price_tier = 'premium' where id = v_priced;

  -- 1. A staple id fails the whole call and writes nothing.
  begin
    perform public.apply_ingredient_price_tiers(jsonb_build_array(
      jsonb_build_object('id', v_unpriced, 'price_tier', 'budget'),
      jsonb_build_object('id', v_staple, 'price_tier', 'budget')));
    v_report := v_report || E'\nFAIL 1: staple id accepted';
    v_fail := true;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    if v_state = '22023'
       and (select price_tier from public.ingredients where id = v_unpriced) is null then
      v_report := v_report || E'\nPASS 1: staple id rejected (22023), nothing written';
    else
      v_report := v_report || E'\nFAIL 1: staple id gave ' || v_state;
      v_fail := true;
    end if;
  end;

  -- 2. A non alcoholic id fails with 22023.
  begin
    perform public.apply_ingredient_price_tiers(jsonb_build_array(
      jsonb_build_object('id', v_non_alcoholic, 'price_tier', 'mid')));
    v_report := v_report || E'\nFAIL 2: non alcoholic id accepted';
    v_fail := true;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_report := v_report || case when v_state = '22023'
      then E'\nPASS 2: non alcoholic id rejected (22023)'
      else E'\nFAIL 2: non alcoholic id gave ' || v_state end;
    v_fail := v_fail or v_state <> '22023';
  end;

  -- 3. An unknown id and an unknown tier fail with 22023.
  begin
    perform public.apply_ingredient_price_tiers(jsonb_build_array(
      jsonb_build_object('id', gen_random_uuid(), 'price_tier', 'mid')));
    v_report := v_report || E'\nFAIL 3a: unknown id accepted';
    v_fail := true;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_report := v_report || case when v_state = '22023'
      then E'\nPASS 3a: unknown id rejected (22023)'
      else E'\nFAIL 3a: unknown id gave ' || v_state end;
    v_fail := v_fail or v_state <> '22023';
  end;
  begin
    perform public.apply_ingredient_price_tiers(jsonb_build_array(
      jsonb_build_object('id', v_unpriced, 'price_tier', 'cheap')));
    v_report := v_report || E'\nFAIL 3b: unknown tier accepted';
    v_fail := true;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate;
    v_report := v_report || case when v_state = '22023'
      then E'\nPASS 3b: unknown tier rejected (22023)'
      else E'\nFAIL 3b: unknown tier gave ' || v_state end;
    v_fail := v_fail or v_state <> '22023';
  end;

  -- 4. A priced row is skipped, never overwritten; an unpriced row is written.
  v_result := public.apply_ingredient_price_tiers(jsonb_build_array(
    jsonb_build_object('id', v_unpriced, 'price_tier', 'budget'),
    jsonb_build_object('id', v_priced, 'price_tier', 'budget')));
  select price_tier into v_priced_tier from public.ingredients where id = v_priced;
  if v_result = '{"written": 1, "skipped": 1}'::jsonb
     and v_priced_tier = 'premium'
     and (select price_tier from public.ingredients where id = v_unpriced) = 'budget' then
    v_report := v_report || E'\nPASS 4: written 1, skipped 1, priced row kept';
  else
    v_report := v_report || E'\nFAIL 4: got ' || v_result::text || ', priced row now ' || v_priced_tier;
    v_fail := true;
  end if;

  -- 5. Only service_role may execute it.
  if has_function_privilege('anon', 'public.apply_ingredient_price_tiers(jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.apply_ingredient_price_tiers(jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.apply_ingredient_price_tiers(jsonb)', 'execute') then
    v_report := v_report || E'\nFAIL 5: execute grants are wrong';
    v_fail := true;
  else
    v_report := v_report || E'\nPASS 5: service_role only';
  end if;

  raise exception '%', v_report || case when v_fail then E'\nSOME FAIL' else E'\nALL PASS' end;
end;
$$;

rollback;
