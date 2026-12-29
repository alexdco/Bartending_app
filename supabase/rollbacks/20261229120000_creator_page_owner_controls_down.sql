-- Rollback for 20261229120000_creator_page_owner_controls.sql (spec 0110 slice 2).

begin;

drop function public.set_creator_page_hidden(boolean);
drop function public.get_my_creator_page();

commit;
