-- Rollback for 20261203140000_active_seasonal_collection.sql (spec 0080).

begin;

drop function if exists public.active_seasonal_collection(date, text, boolean, int);
drop function if exists public.seasonal_winner_for_date(date, boolean);

notify pgrst, 'reload schema';

commit;
