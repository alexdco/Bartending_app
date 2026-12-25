-- Rollback for 20261128130000_wine_beer_reclassify.sql (spec 0066).
-- Writes back the (id, old_category) pairs captured on 2026-11-28 just
-- before the fix. Rerun this select before applying the fix and confirm it
-- still shows these values:
--
--   select id, name, category from public.ingredients
--   where id in (
--     'bb9dd403-9c15-436d-980c-7cb082e7e030', '47067b63-13d2-4ffa-a94e-3dac16ca55d6',
--     '960526f6-696e-4074-84cb-16605caa0fd7', 'd0c9ed36-b611-4ed1-8901-9221db3259ff',
--     '9afc4bc5-f6b1-449e-ad0f-d82ad18b54f1', '5a83b4ba-5c5c-4c38-b92f-9fc2823cd574',
--     '741c0252-ee5b-44ad-8447-2170040d2db9', '51030db9-4a20-478d-bbc8-b8a1e483d4c2',
--     '24ca0871-63d5-48fe-a1b7-9a026d7fd979', '5c9ed093-ae0b-44a2-b985-e6617784e1da',
--     'fa8541b1-a4ea-4068-911d-5ce58007ca65', '141176f1-ca98-4b80-b292-57a8e6056be9',
--     '314f2772-8fc4-4bae-88ab-756dd131bc04'
--   ) order by name;
--
-- Run this before 20261128120000_alcoholic_category_down.sql, since narrowing
-- the constraint fails while any row is wine_beer. Remove the matching
-- ingredientCategories entries too, or the next classifier run sets them again.

begin;

update public.ingredients i
set category = old.category
from (values
  ('bb9dd403-9c15-436d-980c-7cb082e7e030'::uuid, 'other'),
  ('47067b63-13d2-4ffa-a94e-3dac16ca55d6'::uuid, 'other'),
  ('960526f6-696e-4074-84cb-16605caa0fd7'::uuid, 'other'),
  ('d0c9ed36-b611-4ed1-8901-9221db3259ff'::uuid, 'other'),
  ('9afc4bc5-f6b1-449e-ad0f-d82ad18b54f1'::uuid, 'spirit'),
  ('5a83b4ba-5c5c-4c38-b92f-9fc2823cd574'::uuid, 'other'),
  ('741c0252-ee5b-44ad-8447-2170040d2db9'::uuid, 'spirit'),
  ('51030db9-4a20-478d-bbc8-b8a1e483d4c2'::uuid, 'other'),
  ('24ca0871-63d5-48fe-a1b7-9a026d7fd979'::uuid, 'other'),
  ('5c9ed093-ae0b-44a2-b985-e6617784e1da'::uuid, 'spirit'),
  ('fa8541b1-a4ea-4068-911d-5ce58007ca65'::uuid, 'liqueur'),
  ('141176f1-ca98-4b80-b292-57a8e6056be9'::uuid, 'other'),
  ('314f2772-8fc4-4bae-88ab-756dd131bc04'::uuid, 'other')
) as old(id, category)
where i.id = old.id
  and i.category = 'wine_beer';

commit;
