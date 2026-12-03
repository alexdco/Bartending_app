-- Rollback for 20261203120000_drink_of_the_day.sql (spec 0080).

begin;

drop function if exists public.drink_of_the_day(date, text, boolean);
drop function if exists public.seasonal_pick_for_date(date, boolean);
drop function if exists public.seasonal_clamp_date(date);

notify pgrst, 'reload schema';

commit;
