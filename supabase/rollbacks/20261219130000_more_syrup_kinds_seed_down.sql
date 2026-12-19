-- Rollback for 20261219130000_more_syrup_kinds_seed.sql (spec 0098 task 4,
-- AC-5).
--
-- Clears the five seeded rows, but only where syrup_kind still equals the
-- kind the seed set, so an admin edit made after the seed survives. Users'
-- stored batches are kept and hidden (spec 0082 AC-18); they come back if a
-- kind is set again. Run this before rolling back
-- 20261219120000_more_syrup_kinds.sql.

begin;

update public.ingredients i
set syrup_kind = null
from (values
    ('rich honey syrup (2:1 honey-to-water ratio)', 'honey'),
    ('mixed berry shrub', 'shrub'),
    ('cinnamon syrup', 'flavored'),
    ('peach syrup', 'flavored'),
    ('turbinado or demerara syrup', 'simple')
) as seeded (normalized_name, kind)
where i.normalized_name = seeded.normalized_name
  and i.syrup_kind = seeded.kind;

commit;
