-- Hand run coverage check for spec 0096 (strength data upkeep), AC-13.
-- Paste into the Supabase SQL editor after apply-measure-review and the
-- adminEdit hand fixes.
-- Read only: every statement is a select.
-- Spec: docs/specs/0096-strength-data-upkeep/index.md
--
-- The estimate's scope (spec 0078) is every recipe that is not community and
-- not deleted, the same scope list-measure-review.ts reads.
-- A line's volume is usable when amount_value is above 0 and amount_unit is a
-- volume unit; part, dash, splash, and drop count as usable, matching
-- usableVolume in packages/shared/src/strength.ts.
--
-- Run each part on its own (select it, then run) to see its rows.

-- Part 1: coverage count. Must be 0 after the pass.
select count(*) as unmeasured_unmarked_alcoholic_lines
from public.recipe_ingredients ri
join public.recipes r on r.id = ri.recipe_id
join public.ingredients i on i.id = ri.ingredient_id
where r.source <> 'community'
  and r.deleted_at is null
  and i.category is not null
  and public.is_alcoholic_category(i.category)
  and ri.no_measure_reviewed_at is null
  and (
    ri.amount_value is null
    or ri.amount_value <= 0
    or ri.amount_unit is null
    or ri.amount_unit in ('each', 'slice', 'wedge', 'twist', 'sprig', 'wheel')
  );

-- Part 1b: the lines behind a non zero count, for review.
select r.name as recipe, i.name as ingredient, ri.measure, ri.amount_value, ri.amount_unit
from public.recipe_ingredients ri
join public.recipes r on r.id = ri.recipe_id
join public.ingredients i on i.id = ri.ingredient_id
where r.source <> 'community'
  and r.deleted_at is null
  and i.category is not null
  and public.is_alcoholic_category(i.category)
  and ri.no_measure_reviewed_at is null
  and (
    ri.amount_value is null
    or ri.amount_value <= 0
    or ri.amount_unit is null
    or ri.amount_unit in ('each', 'slice', 'wedge', 'twist', 'sprig', 'wheel')
  )
order by r.name, i.name;

-- Part 2: for information. Marked lines that now have a usable volume.
-- Allowed: the estimator treats them as measured and ignores the mark.
select r.name as recipe, i.name as ingredient, ri.measure, ri.amount_value, ri.amount_unit,
       ri.no_measure_reviewed_at
from public.recipe_ingredients ri
join public.recipes r on r.id = ri.recipe_id
join public.ingredients i on i.id = ri.ingredient_id
where ri.no_measure_reviewed_at is not null
  and ri.amount_value > 0
  and ri.amount_unit is not null
  and ri.amount_unit not in ('each', 'slice', 'wedge', 'twist', 'sprig', 'wheel')
order by r.name, i.name;

-- Part 3: wrong side strength values. Expected empty (guards the AC-1
-- trigger and its backfill): abv on a non alcoholic category, or
-- volume_role on an alcoholic or null category.
select id, name, category, abv, volume_role, strength_reviewed_at
from public.ingredients
where (abv is not null and category is not null and not public.is_alcoholic_category(category))
   or (volume_role is not null and (category is null or public.is_alcoholic_category(category)))
order by name;
