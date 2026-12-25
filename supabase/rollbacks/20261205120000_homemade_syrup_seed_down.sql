-- Rollback for 20261205120000_homemade_syrup_seed.sql (spec 0082 task 6).
--
-- Clears the seeded kinds except Simple Syrup, which the tracker migration
-- tagged. Users' stored batches are kept and hidden (AC-18); they come back if
-- a kind is set again. Kinds an admin set by hand after the seed on these
-- same rows are cleared too.

begin;

update public.ingredients
set syrup_kind = null
where normalized_name in (
  'sugar syrup',
  'grenadine',
  'spiced grenadine',
  'honey syrup',
  'orgeat syrup',
  'honey-lavender syrup',
  'horseradish-infused honey syrup',
  'mint simple syrup',
  'mint syrup',
  'lemongrass simple syrup',
  'blueberry simple syrup (homemade recipe below)',
  'ginger syrup',
  'raspberry syrup',
  'pineapple syrup',
  'passion fruit syrup',
  'vanilla syrup',
  'lime syrup',
  'lavender syrup',
  'rosemary syrup',
  'coriander syrup',
  'galangal syrup',
  'celery syrup',
  'saffron syrup',
  'bamboo leaf syrup',
  'canary melon syrup',
  'pickled jalapeño pepper syrup'
);

commit;
