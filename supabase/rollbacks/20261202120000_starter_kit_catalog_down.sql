-- Rollback for 20261202120000_starter_kit_catalog.sql (spec 0077, task 1).
-- The function is read only and stores nothing, so dropping it loses no data.
-- Both apps' starter kit pages show their error state until it is back.

drop function if exists public.starter_kit_catalog(text, boolean);
