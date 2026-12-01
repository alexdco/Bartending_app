-- Rollback for 20261130140000_named_collections.sql (spec 0073, task 1).
-- Drops every collection function, both tables, and their trigger
-- functions. Every collection, its drinks, and every share link are lost.
-- favorites is untouched. Paste into the dashboard SQL editor.

begin;

drop function if exists public.copy_shared_collection(text);
drop function if exists public.fetch_shared_collection_recipes(text, text, integer, integer, boolean);
drop function if exists public.fetch_shared_collection(text);
drop function if exists public.collection_id_for_token(text);
drop function if exists public.set_collection_sharing(uuid, text);
drop function if exists public.fetch_collection_recipes(uuid, text, integer, integer, boolean);
drop function if exists public.fetch_favorites_summary(boolean);
drop function if exists public.fetch_collections(boolean);

drop table if exists public.collection_recipes;
drop table if exists public.collections;

drop function if exists public.collection_recipes_touch_collection();
drop function if exists public.collection_recipes_enforce_limit();
drop function if exists public.collections_enforce_limit();

notify pgrst, 'reload schema';

commit;
