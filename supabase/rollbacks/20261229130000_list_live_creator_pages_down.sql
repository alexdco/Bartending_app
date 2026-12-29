-- Rollback for 20261229130000_list_live_creator_pages.sql (spec 0110 slice 3).

begin;

drop function public.list_live_creator_pages();

commit;
