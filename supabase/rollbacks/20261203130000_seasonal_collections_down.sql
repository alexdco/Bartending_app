-- Rollback for 20261203130000_seasonal_collections.sql (spec 0080).
-- Dropping the parent last; the child tables cascade from it anyway.

begin;

drop table if exists public.seasonal_collection_translations;
drop table if exists public.seasonal_collection_windows;
drop table if exists public.seasonal_collection_tags;
drop table if exists public.seasonal_collections;

notify pgrst, 'reload schema';

commit;
