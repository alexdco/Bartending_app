-- Spec 0066 (wine, beer, and sake ingredient category), build plan step 6:
-- the reviewed reclassification. Sets exactly the rows listed in
-- packages/import-job/src/catalogOverrides.json ingredientCategories, keyed
-- by id (looked up from each entry's normalized_name on 2026-11-28; one row
-- per key). Champagne (a8d283b2-...) is already wine_beer from the tracer
-- row in 20261128120000_alcoholic_category.sql, so it is not repeated here.
-- Spec: docs/specs/0066-wine-beer-sake-category/index.md
--
-- Leaves category_source_name_hash alone (SQL cannot compute it); the
-- overrides keep these rows correct on later classifier runs (AC-8).
--
-- Applied by hand in the dashboard SQL editor, after
-- 20261128120000_alcoholic_category.sql. Before applying, rerun the select in
-- the rollback file's header and confirm the old categories still match.
-- Rollback: supabase/rollbacks/20261128130000_wine_beer_reclassify_down.sql.
-- Check afterwards: part 1 of supabase/tests/alcoholic_category_check.sql
-- returns no rows (AC-9).

begin;

do $fix$
declare
  v_n integer;
begin
  update public.ingredients i
  set category = 'wine_beer'
  from (values
    ('bb9dd403-9c15-436d-980c-7cb082e7e030'::uuid, 'Apple Cider, Warmed'),
    ('47067b63-13d2-4ffa-a94e-3dac16ca55d6'::uuid, 'Beer'),
    ('960526f6-696e-4074-84cb-16605caa0fd7'::uuid, 'Cider'),
    ('d0c9ed36-b611-4ed1-8901-9221db3259ff'::uuid, 'Corona'),
    ('9afc4bc5-f6b1-449e-ad0f-d82ad18b54f1'::uuid, 'Guinness Stout'),
    ('5a83b4ba-5c5c-4c38-b92f-9fc2823cd574'::uuid, 'Lager'),
    ('741c0252-ee5b-44ad-8447-2170040d2db9'::uuid, 'Prosecco'),
    ('51030db9-4a20-478d-bbc8-b8a1e483d4c2'::uuid, 'Red Wine'),
    ('24ca0871-63d5-48fe-a1b7-9a026d7fd979'::uuid, 'Rose'),
    ('5c9ed093-ae0b-44a2-b985-e6617784e1da'::uuid, 'Sparkling Wine (suggested Amount To Top)'),
    ('fa8541b1-a4ea-4068-911d-5ce58007ca65'::uuid, 'White Wine'),
    ('141176f1-ca98-4b80-b292-57a8e6056be9'::uuid, 'Wine'),
    ('314f2772-8fc4-4bae-88ab-756dd131bc04'::uuid, 'Zima')
  ) as fix(id, name)
  where i.id = fix.id
    and i.name = fix.name
    and i.category is distinct from 'wine_beer';

  get diagnostics v_n = row_count;
  if v_n <> 13 then
    raise exception 'expected to reclassify 13 ingredients, matched %; nothing changed', v_n;
  end if;
end;
$fix$;

commit;
