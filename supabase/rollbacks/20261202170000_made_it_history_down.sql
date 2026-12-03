-- Rollback for 20261202170000_made_it_history.sql (spec 0079).

begin;

drop function if exists public.fetch_made_it_entries(text, integer, integer, boolean);
drop function if exists public.fetch_made_it_summary(boolean);

notify pgrst, 'reload schema';

commit;
