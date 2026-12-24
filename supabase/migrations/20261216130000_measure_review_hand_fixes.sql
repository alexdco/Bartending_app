-- Spec 0096 (strength data upkeep), AC-10: the seven adminEdit rows of the
-- measure review pass (packages/shared/scripts/measure-review.json), written
-- as one data fix instead of seven admin editor saves.
-- Spec: docs/specs/0096-strength-data-upkeep/index.md
--
-- Run it in the dashboard SQL editor. It runs in one transaction, and every
-- step checks the line is still in the state the review file saw, so any
-- surprise raises and nothing is changed.
--
-- Amounts come from the shared parseMeasure for each new measure:
--   "1 tsp" 1 tsp, "3-4 drops" 3 to 4 drop, "2 tsp" 2 tsp,
--   "1 sprig" 1 sprig, "2 1/4 oz" 2.25 oz.
-- Lines whose ingredient or measure changes lose their translations, which
-- translate-catalog.ts fills again (AC-8). Landrace and Texas Negroni get new
-- English instructions, so their recipe hash changes and translate-catalog.ts
-- retranslates them too. The catalog recipe (Broadside) is admin locked, as
-- apply_measure_review does (spec 0056).
--
-- Wormwood and Griottissimo Cherry are each used only by their one recipe and
-- are not liqueurs (a fresh herb and a cocktail cherry), so they are
-- reclassified to other. The AC-1 trigger clears their abv and review stamp,
-- and the next propose-ingredient-strength.ts run lists them for a volume role.
--
-- Left as is: the now unused broken ingredients ("⅙ Oz Absinthe (...)",
-- "–4 Drops Angostura Bitters", "Spoonfuls Fernet-Branca (...)",
-- "Additional Revolution Austin Reserve Gin (...)", "Landrace Blue Corn",
-- "Greenall's London Dry Gin", "Huitlacoche").
--
-- Rollback (by hand, in one transaction): the old values are the
-- expected_* values checked below. Put each line back with its old ingredient
-- and measure, reinsert the deleted lines with the measures listed in the
-- step comments, restore the two instruction texts with the reverse
-- replace(), set Wormwood and Griottissimo Cherry back to liqueur (their abv,
-- 55 and 25, then need review again), and clear Broadside's admin_locked_at.

do $fix$
declare
  v_rows int;

  c_obituary constant uuid := '5b056f8f-f4df-48aa-9add-c599ace14b1d';
  c_rose constant uuid := 'ebf52bcb-3ec2-4c07-8824-04bb3b6866bf';
  c_ditmars constant uuid := '5435b53b-8cf0-41cb-828e-d72315561e6c';
  c_broadside constant uuid := 'c9863576-bc86-463c-8ab6-c1394a253c27';
  c_texas constant uuid := '1a7f7033-7362-413c-81b4-d188b3b43c05';
  c_landrace constant uuid := '6ca40295-c0ab-4100-8300-e370aa92084a';

  c_absinthe constant uuid := '5dbc8d69-0071-4b7e-be9a-0f88181fbc07';
  c_angostura constant uuid := '72b3b675-9a06-4b3a-97c1-dea32317f236';
  c_fernet constant uuid := '944e249e-661d-4e05-9a90-7ad9e5b71752';
  c_wormwood constant uuid := '2806bf4c-f034-4da7-aced-a139219c7420';
  c_griottissimo constant uuid := '52210d4f-a076-481b-ad61-d9085f9ca157';
  c_texas_gin constant uuid := '083910e8-13e2-431d-95e5-d6eeedea0544';

  c_broken_absinthe constant uuid := '1fdc291a-7cd9-47a6-b715-24bb44639e65';
  c_broken_angostura constant uuid := 'ce82f2a4-5bb5-494e-ad4d-0ad3ea24a1f5';
  c_broken_fernet constant uuid := 'ec86f913-40e6-417c-89ee-46814a156650';
  c_broken_float constant uuid := 'c42934d3-7238-475b-93fe-3592b9729983';
begin
  -- Obituary: "⅙ Oz Absinthe (1 Bar Spoon, ...)", no measure -> Absinthe, "1 tsp".
  delete from public.recipe_ingredient_translations
  where recipe_id = c_obituary and ingredient_id = c_broken_absinthe;
  update public.recipe_ingredients
  set ingredient_id = c_absinthe, measure = '1 tsp',
      amount_value = 1, amount_max_value = null, amount_unit = 'tsp'
  where recipe_id = c_obituary and ingredient_id = c_broken_absinthe and measure is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Obituary absinthe line not as expected (% rows)', v_rows; end if;

  -- Rose De Varsovie: "–4 Drops Angostura Bitters", "3" -> Angostura Bitters, "3-4 drops".
  delete from public.recipe_ingredient_translations
  where recipe_id = c_rose and ingredient_id = c_broken_angostura;
  update public.recipe_ingredients
  set ingredient_id = c_angostura, measure = '3-4 drops',
      amount_value = 3, amount_max_value = 4, amount_unit = 'drop'
  where recipe_id = c_rose and ingredient_id = c_broken_angostura and measure = '3';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Rose De Varsovie bitters line not as expected (% rows)', v_rows; end if;

  -- The Ditmars: "Spoonfuls Fernet-Branca (...)", "2" -> Fernet-Branca, "2 tsp".
  delete from public.recipe_ingredient_translations
  where recipe_id = c_ditmars and ingredient_id = c_broken_fernet;
  update public.recipe_ingredients
  set ingredient_id = c_fernet, measure = '2 tsp',
      amount_value = 2, amount_max_value = null, amount_unit = 'tsp'
  where recipe_id = c_ditmars and ingredient_id = c_broken_fernet and measure = '2';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'The Ditmars fernet line not as expected (% rows)', v_rows; end if;

  -- Broadside: Wormwood is the fresh herb crushed over ice. Reclassify it
  -- (the AC-1 trigger clears abv, volume_role, strength_reviewed_at) and
  -- write the line as "1 sprig" instead of "1 Fresh".
  update public.ingredients set category = 'other'
  where id = c_wormwood and category = 'liqueur';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Wormwood not a liqueur as expected (% rows)', v_rows; end if;

  delete from public.recipe_ingredient_translations
  where recipe_id = c_broadside and ingredient_id = c_wormwood;
  update public.recipe_ingredients
  set measure = '1 sprig', amount_value = 1, amount_max_value = null, amount_unit = 'sprig'
  where recipe_id = c_broadside and ingredient_id = c_wormwood and measure = '1 Fresh';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Broadside wormwood line not as expected (% rows)', v_rows; end if;

  update public.recipes set admin_locked_at = coalesce(admin_locked_at, now())
  where id = c_broadside and source = 'catalog' and deleted_at is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Broadside not a live catalog recipe (% rows)', v_rows; end if;

  -- Pink Panther: Griottissimo Cherry is the cocktail cherry garnish.
  -- Reclassify it; the line keeps its "1" measure and its translations.
  update public.ingredients set category = 'other'
  where id = c_griottissimo and category = 'liqueur';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Griottissimo Cherry not a liqueur as expected (% rows)', v_rows; end if;

  -- Texas Negroni: drop the "Additional ... Gin (small amount to float on top)"
  -- line (no measure) and fold the float into the gin line: "2 oz" -> "2 1/4 oz".
  delete from public.recipe_ingredients
  where recipe_id = c_texas and ingredient_id = c_broken_float and measure is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Texas Negroni float line not as expected (% rows)', v_rows; end if;

  delete from public.recipe_ingredient_translations
  where recipe_id = c_texas and ingredient_id = c_texas_gin;
  update public.recipe_ingredients
  set measure = '2 1/4 oz', amount_value = 2.25, amount_max_value = null, amount_unit = 'oz'
  where recipe_id = c_texas and ingredient_id = c_texas_gin and measure = '2 oz';
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Texas Negroni gin line not as expected (% rows)', v_rows; end if;

  update public.recipes
  set instructions = replace(
        instructions,
        'Carefully float a small additional amount of gin over the cocktail.',
        'Carefully float the remaining 1/4 oz of gin over the cocktail.'),
      updated_at = now()
  where id = c_texas
    and position('Carefully float a small additional amount of gin over the cocktail.' in instructions) > 0;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Texas Negroni instructions not as expected (% rows)', v_rows; end if;

  -- Landrace: the infusion prep was imported as five drink lines. Remove them
  -- (old measures: Landrace Blue Corn "8 oz", Greenall's London Dry Gin
  -- "1 Liter", Huitlacoche "32 oz", Everclear "4 Cups", Dry Vermouth none)
  -- and move their amounts into the prep steps of the instructions.
  delete from public.recipe_ingredients ri
  using public.ingredients i
  where ri.recipe_id = c_landrace
    and i.id = ri.ingredient_id
    and (i.id, ri.measure) in (
      ('d08ea41f-5dd8-41e8-a025-bd37eb1b563d'::uuid, '8 oz'),
      ('cdae86ad-cf94-44e9-93bf-8d53f95634d2'::uuid, '1 Liter'),
      ('1777bc9d-b34d-486e-8b8b-749c53e898d5'::uuid, '32 oz'),
      ('ba415de4-a8e2-407c-b2b9-aa5409ac6fb7'::uuid, '4 Cups'));
  get diagnostics v_rows = row_count;
  if v_rows <> 4 then raise exception 'Landrace prep lines not as expected (% rows)', v_rows; end if;

  delete from public.recipe_ingredients
  where recipe_id = c_landrace
    and ingredient_id = 'c4f0b968-5c08-4240-851a-05ca355616fc'
    and measure is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Landrace dry vermouth line not as expected (% rows)', v_rows; end if;

  update public.recipes
  set instructions = replace(replace(
        instructions,
        'Combine the blue corn and gin in a clean, airtight container.',
        'Combine 8 oz blue corn and 1 liter Greenall''s London Dry Gin in a clean, airtight container.'),
        'Combine the huitlacoche and Everclear in a sealed container.',
        'Combine 32 oz huitlacoche and 4 cups Everclear in a sealed container.'),
      updated_at = now()
  where id = c_landrace
    and position('Combine the blue corn and gin in a clean, airtight container.' in instructions) > 0
    and position('Combine the huitlacoche and Everclear in a sealed container.' in instructions) > 0;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then raise exception 'Landrace instructions not as expected (% rows)', v_rows; end if;
end;
$fix$;
