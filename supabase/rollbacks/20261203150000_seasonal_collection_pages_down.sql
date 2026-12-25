-- Rollback for 20261203150000_seasonal_collection_pages.sql (spec 0080, task 4).
begin;

drop function if exists public.seasonal_collection_recipes(text, text, boolean, int, int);
drop function if exists public.seasonal_collections_list(text, date);
drop function if exists public.seasonal_window_for_date(uuid, date);
drop function if exists public.seasonal_month_day(int, int, int);
drop function if exists public.seasonal_collection_members(uuid, boolean);

notify pgrst, 'reload schema';

commit;
