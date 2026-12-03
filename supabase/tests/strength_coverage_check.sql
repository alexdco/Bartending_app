-- Hand run coverage check for spec 0078 (drink strength estimate), AC-14.
-- Paste into the Supabase SQL editor after running apply-ingredient-strength.
-- Read only: every statement is a select.
-- Spec: docs/specs/0078-drink-strength-estimate/index.md
--
-- Run each part on its own (select it, then run) to see its rows.

-- Part 1: coverage counts. Both must be 0 after the seed is applied.
select
  (select count(*)
     from public.ingredients
     where category is not null
       and public.is_alcoholic_category(category)
       and abv is null) as alcoholic_missing_abv,
  (select count(*)
     from public.ingredients
     where category is not null
       and not public.is_alcoholic_category(category)
       and volume_role is null) as non_alcoholic_missing_role;

-- Part 2: wrong field for the category, for review. Expected empty. These
-- values are never read (AC-9), but a row here usually means the ingredient
-- was reclassified after review and needs a fresh look.
select id, name, category, abv, volume_role, strength_reviewed_at
from public.ingredients
where category is not null
  and (
    (abv is not null and not public.is_alcoholic_category(category))
    or (volume_role is not null and public.is_alcoholic_category(category))
  )
order by name;

-- Part 3: staples. Every row must say PASS.
select
  s.normalized_name,
  s.expected_role,
  i.volume_role as actual_role,
  case when i.volume_role = s.expected_role then 'PASS' else 'FAIL' end as result
from (values ('ice', 'garnish'), ('water', 'liquid')) as s (normalized_name, expected_role)
left join public.ingredients i on i.normalized_name = s.normalized_name
order by s.normalized_name;
