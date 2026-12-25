-- Rollback for 20261205130000_save_my_recipe_version.sql (spec 0083).
-- Drops every version and its lines.

begin;

drop function if exists public.fetch_my_recipe_versions(text, boolean);
drop function if exists public.fetch_recipe_version(uuid, text, boolean);
drop function if exists public.fetch_recipe_versions(uuid, text, boolean);
drop function if exists public.acknowledge_recipe_version_original(uuid);
drop function if exists public.save_recipe_version(uuid, uuid, text, text, jsonb, text, timestamptz);
drop function if exists public.recipe_version_lines_json(uuid, text);
drop function if exists public.version_is_mocktail_safe(uuid);
drop function if exists public.recipe_content_fingerprint(uuid);
drop function if exists public.recipe_is_visible(uuid);

drop table if exists public.recipe_version_ingredients;
drop table if exists public.recipe_versions;
drop function if exists public.recipe_versions_keep_links();

notify pgrst, 'reload schema';

commit;
