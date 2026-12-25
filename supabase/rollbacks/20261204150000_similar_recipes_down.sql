-- Rollback for 20261204150000_similar_recipes.sql (spec 0081, build task 5).
-- similar_recipes is new, so rolling back drops it.
begin;

drop function if exists public.similar_recipes(uuid, integer, text, boolean);

commit;
