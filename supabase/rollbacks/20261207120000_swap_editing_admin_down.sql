-- Rollback for 20261207120000_swap_editing_admin.sql: removes the three swap
-- admin RPCs, puts the rank key back as a plain (not deferrable) unique
-- constraint, and drops ingredients.substitutes_source with its two checks.
-- Swap rows and substitutes_reviewed_at are left as they are.

begin;

drop function if exists public.admin_list_ingredient_substitutes(text, boolean, boolean, boolean, boolean, boolean, integer);
drop function if exists public.admin_clear_ingredient_substitutes_review(uuid);
drop function if exists public.admin_set_ingredient_substitutes(uuid, jsonb);

alter table public.ingredient_substitutes
  drop constraint ingredient_substitutes_ingredient_rank_key;

alter table public.ingredient_substitutes
  add constraint ingredient_substitutes_ingredient_rank_key
    unique (ingredient_id, rank);

alter table public.ingredients
  drop constraint ingredients_substitutes_source_paired_check,
  drop constraint ingredients_substitutes_source_check;

alter table public.ingredients
  drop column substitutes_source;

commit;
