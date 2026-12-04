-- Rollback for 20261204130000_taste_axis_synonyms.sql (spec 0081, build task 3).
-- Clears the axis on every taste tag except the eight core tags, which keep
-- mapping to themselves (they belong to 20261204120000_taste_profile.sql).
-- Note: this also clears any axis an admin set later through the Counts as
-- picker (build task 7), since the two can't be told apart.
update public.tags
set taste_axis = null
where taste_axis is not null
  and normalized_name not in ('sweet', 'sour', 'bitter', 'boozy', 'refreshing', 'fruity', 'spicy', 'creamy');
