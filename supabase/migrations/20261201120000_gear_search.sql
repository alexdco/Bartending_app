-- Spec 0075 (filter by glassware and tools), build task 1: the glass
-- backfill, glass_family_of and required_tool_of, the user_gear table, and
-- search_recipes with use_gear.
-- Spec: docs/specs/0075-filter-glassware-tools/index.md
--
-- search_recipes is copied unchanged from its latest migration
-- (20261119140000_mocktails_only_search_detail.sql, the live definition on
-- 2026-12-01), adding only the use_gear parameter, the three gear columns,
-- and the gear filter beside mocktails_only. A new argument list and return
-- type needs a drop and create. use_gear defaults to false, so callers that
-- omit it (the server render, the hero search, the admin list, and the
-- submissions duplicate check) get the same rows as before, with the new
-- columns null and hidden_by_gear 0 (AC-5).
--
-- user_gear is granted select to anon (no writes). search_recipes is
-- security invoker and anon can call it, and Postgres checks table
-- privileges on every call even when use_gear is false, so without the grant
-- every anon search would fail. The owner only policies compare
-- auth.uid() (null for anon) with user_id, so anon always reads zero rows:
-- gear is treated as unset (AC-14). Agreed during /develop on 2026-12-01.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261201120000_gear_search_down.sql.
-- Checks: supabase/tests/gear_search_check.sql.

begin;

-- 1. AC-1: non catalog rows to their canonicalGlass value. Spec 0036's
-- backfill covered catalog rows only. On 2026-12-01 the only non catalog
-- value canonicalGlass changes is 'Highball Glass' (2 rows); every other
-- value is already canonical or an unknown glass left as it is.
update public.recipes
set glass = 'Highball glass'
where source <> 'catalog'
  and glass = 'Highball Glass';

-- 2. AC-2: a glass's family, case insensitive. Keep in step with
-- GLASS_FAMILY_BY_GLASS in packages/shared/src/gear.ts (gear.test.ts parses
-- this function). Jar, mason jar, pitcher, punch bowl, no glass, and any
-- unknown glass have no family.
create function public.glass_family_of(glass text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case lower(trim(glass))
    when 'cocktail glass' then 'stemmed'
    when 'coupe' then 'stemmed'
    when 'martini glass' then 'stemmed'
    when 'nick and nora glass' then 'stemmed'
    when 'margarita glass' then 'stemmed'
    when 'margarita/coupette glass' then 'stemmed'
    when 'whiskey sour glass' then 'stemmed'
    when 'highball glass' then 'tall'
    when 'collins glass' then 'tall'
    when 'hurricane glass' then 'tall'
    when 'rocks glass' then 'short'
    when 'old-fashioned glass' then 'short'
    when 'shot glass' then 'shot'
    when 'double shot glass' then 'shot'
    when 'cordial glass' then 'shot'
    when 'pousse cafe glass' then 'shot'
    when 'wine glass' then 'wine'
    when 'white wine glass' then 'wine'
    when 'champagne flute' then 'wine'
    when 'balloon glass' then 'wine'
    when 'brandy snifter' then 'wine'
    when 'coffee mug' then 'mug'
    when 'irish coffee cup' then 'mug'
    when 'copper mug' then 'mug'
    when 'tiki mug' then 'mug'
    when 'beer mug' then 'mug'
    when 'pint glass' then 'beer'
    when 'pilsner glass' then 'beer'
    when 'beer glass' then 'beer'
    else null
  end;
$$;

-- 3. AC-3: the tool a method needs. build, layer, and no method need none.
create function public.required_tool_of(method text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case method
    when 'shake' then 'shaker'
    when 'stir' then 'mixing_glass'
    when 'blend' then 'blender'
    else null
  end;
$$;

revoke execute on function public.glass_family_of(text) from public;
revoke execute on function public.required_tool_of(text) from public;
grant execute on function public.glass_family_of(text) to anon, authenticated, service_role;
grant execute on function public.required_tool_of(text) to anon, authenticated, service_role;

-- 4. user_gear (AC-4, AC-5, AC-14). null = not set (owns everything),
-- '{}' = owns none.
create table public.user_gear (
  user_id uuid primary key references auth.users (id) on delete cascade,
  tools text[] check (tools <@ array['shaker', 'mixing_glass', 'blender']::text[]),
  glass_families text[] check (
    glass_families <@ array['stemmed', 'tall', 'short', 'shot', 'wine', 'mug', 'beer']::text[]
  ),
  only_my_gear boolean not null default false,
  updated_at timestamptz not null default now()
);

create trigger user_gear_set_updated_at
  before update on public.user_gear
  for each row execute function public.set_updated_at();

alter table public.user_gear enable row level security;

create policy user_gear_select on public.user_gear
  for select
  using ((select auth.uid()) = user_id);

create policy user_gear_insert on public.user_gear
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_gear_update on public.user_gear
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy user_gear_delete on public.user_gear
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.user_gear from public, anon, authenticated;
grant select, insert, update, delete on public.user_gear to authenticated;
grant select on public.user_gear to anon;
grant all on public.user_gear to service_role;

-- 5. search_recipes gains use_gear (AC-5, AC-6, AC-7, AC-11).
drop function public.search_recipes(text, text, integer, integer, text, text, boolean);

create function public.search_recipes(
  query text default ''::text,
  status_filter text default null::text,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  sort_order text default 'popular'::text,
  mocktails_only boolean default false,
  use_gear boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text,
  missing_tool text,
  missing_glass_family text,
  hidden_by_gear integer
)
language sql
stable
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(locale) as locale,
           public.locale_search_config(locale) as cfg
  ),
  cjk_query as (
    select public.search_fold(query) as folded,
           public.has_cjk(query) and public.search_fold(query) <> '' as active
  ),
  name_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           0 as match_bucket,
           greatest(
             ts_rank(r.name_search, websearch_to_tsquery('english', query), 1),
             coalesce(ts_rank(rt.name_search, websearch_to_tsquery((select cfg from resolved_locale), query), 1), 0)
           ) as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and (
        r.name_search @@ websearch_to_tsquery('english', query)
        or (rt.name_search is not null and rt.name_search @@ websearch_to_tsquery((select cfg from resolved_locale), query))
      )
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  name_trgm_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           extensions.word_similarity(query, r.name) as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and query operator(extensions.<%) r.name
      and r.id not in (select nm.id from name_matches nm)
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  name_cjk_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           (case when starts_with(public.search_fold(rt.name), (select folded from cjk_query))
                 then 1.0 else 0.5 end)::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where (select active from cjk_query)
      and r.deleted_at is null
      and rt.name is not null
      and strpos(public.search_fold(rt.name), (select folded from cjk_query)) > 0
      and r.id not in (select nm.id from name_matches nm)
      and r.id not in (select ntm.id from name_trgm_matches ntm)
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  -- Spec 0056 AC-12: a merged duplicate's old name finds the kept recipe.
  -- Same trigram rule and rank as name_trgm_matches; a recipe with several
  -- merge aliases takes its best one.
  alias_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           max(extensions.word_similarity(query, ra.alias))::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipe_aliases ra
    join public.recipes r on r.id = ra.recipe_id
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where ra.source = 'merge'
      and r.deleted_at is null
      and query <> ''
      and query operator(extensions.<%) ra.alias
      and r.id not in (select nm.id from name_matches nm)
      and r.id not in (select ntm.id from name_trgm_matches ntm)
      and r.id not in (select ncm.id from name_cjk_matches ncm)
      and (status_filter is null or r.alcoholic_status = status_filter)
    group by r.id, rt.name, r.name, r.image_url, r.alcoholic_status, r.fame_score
  ),
  ingredient_matches as (
    select distinct r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           2 as match_bucket,
           0::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    join public.recipe_ingredients ri on ri.recipe_id = r.id
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and (
        query operator(extensions.<%) i.name
        or (it.name is not null and query operator(extensions.<%) it.name)
        or ((select active from cjk_query)
            and it.name is not null
            and strpos(public.search_fold(it.name), (select folded from cjk_query)) > 0)
      )
      and r.id not in (select nm.id from name_matches nm)
      and r.id not in (select ntm.id from name_trgm_matches ntm)
      and r.id not in (select ncm.id from name_cjk_matches ncm)
      and r.id not in (select am.id from alias_matches am)
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  browse_all as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           0 as match_bucket,
           0::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query = ''
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  combined as (
    select * from name_matches
    union all
    select * from name_trgm_matches
    union all
    select * from name_cjk_matches
    union all
    select * from alias_matches
    union all
    select * from ingredient_matches
    union all
    select * from browse_all
  ),
  -- Spec 0061: which order to use, and which alphabet A to Z compares in.
  -- Any value other than exactly 'az' is Popular (AC-14, same rule as
  -- parseSearchSort). resolve_locale returns null for English.
  sort_key as (
    select (select rl.locale from resolved_locale rl) as loc,
           search_recipes.sort_order = 'az' as az
  ),
  -- Spec 0075: the caller's gear, always exactly one row. Without use_gear,
  -- with no session, or with no user_gear row, every field is null (unset).
  -- RLS limits the read to the caller's own row.
  gear as (
    select g.tools, g.glass_families, coalesce(g.only_my_gear, false) as only_my_gear
    from (select 1) as one
    left join public.user_gear g
      on search_recipes.use_gear
      and g.user_id = (select auth.uid())
  ),
  -- AC-3: a tool is missing when one is needed, tools is set, and the user
  -- lacks it; a shaker also covers the mixing glass. AC-6: a glass family is
  -- missing when glass_families is set and lacks the recipe's family.
  labelled as (
    select c.*,
           case
             when gr.tools is null then null
             when public.required_tool_of(r.method) is null then null
             when public.required_tool_of(r.method) = any (gr.tools) then null
             when public.required_tool_of(r.method) = 'mixing_glass'
                  and 'shaker' = any (gr.tools) then null
             else public.required_tool_of(r.method)
           end as missing_tool,
           case
             when gr.glass_families is null then null
             when public.glass_family_of(r.glass) = any (gr.glass_families) then null
             else public.glass_family_of(r.glass)
           end as missing_glass_family,
           gr.only_my_gear
    from combined c
    join public.recipes r on r.id = c.id
    cross join gear gr
    -- Spec 0063 AC-5: filtered before limit and offset, so a page holds up
    -- to page_limit mocktail safe recipes. False (the default) keeps every row.
    where not search_recipes.mocktails_only
       or c.id in (select ms.id from public.mocktail_safe_recipes ms)
  ),
  -- AC-7: with only_my_gear on and tools set, a recipe needing a missing
  -- tool is hidden, before limit and offset. Glass never hides.
  flagged as (
    select l.*, (l.only_my_gear and l.missing_tool is not null) as gear_hidden
    from labelled l
  )
  select c.id, c.name, c.image_url, c.alcoholic_status, c.base_name,
         c.missing_tool, c.missing_glass_family,
         -- AC-11: rows the gear filter removed from the whole unpaged result.
         (select count(*) from flagged f where f.gear_hidden)::integer as hidden_by_gear
  from flagged c
  cross join sort_key s
  where not c.gear_hidden
  -- Popular: every A to Z term is null, so this is the pre 0061 order exactly
  -- (AC-3). A to Z: match bucket, then the displayed name under the locale's
  -- ICU collation (AC-4 to AC-6). COLLATE needs a literal, hence one term per
  -- locale; only one is ever non null. Keep in sync with SUPPORTED_LOCALES.
  order by
    c.match_bucket asc,
    case when s.az then null else c.rank end desc,
    case when s.az then null else c.fame_score end desc nulls last,
    (case when s.az and s.loc is null then c.name end) collate "en-x-icu",
    (case when s.az and s.loc = 'es' then c.name end) collate "es-x-icu",
    (case when s.az and s.loc = 'pt' then c.name end) collate "pt-x-icu",
    (case when s.az and s.loc = 'fr' then c.name end) collate "fr-x-icu",
    (case when s.az and s.loc = 'ru' then c.name end) collate "ru-x-icu",
    (case when s.az and s.loc = 'hi' then c.name end) collate "hi-x-icu",
    (case when s.az and s.loc = 'ja' then c.name end) collate "ja-x-icu",
    (case when s.az and s.loc = 'ko' then c.name end) collate "ko-x-icu",
    (case when s.az and s.loc = 'zh' then c.name end) collate "zh-Hans-x-icu",
    c.name asc,
    c.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
$function$;

revoke execute on function public.search_recipes(text, text, integer, integer, text, text, boolean, boolean) from public;
grant execute on function public.search_recipes(text, text, integer, integer, text, text, boolean, boolean)
  to anon, authenticated, service_role;

notify pgrst, 'reload schema';

commit;
