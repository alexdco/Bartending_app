-- Rollback for 20261202160000_recipe_notes_made_it_log.sql (spec 0079).
-- Drops every user's private notes and made it log. Run
-- 20261202170000_made_it_history_down.sql first.

begin;

drop function if exists public.fetch_recipe_journal(uuid);
drop table if exists public.made_it_entries;
drop function if exists public.made_it_entries_enforce_rules();
drop table if exists public.recipe_notes;

notify pgrst, 'reload schema';

commit;
