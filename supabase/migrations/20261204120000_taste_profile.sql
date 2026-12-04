-- Spec 0081 (taste based discovery), build task 1: the taste profile table,
-- tags.taste_axis (the eight core tags only; synonyms come in task 3), the
-- recipe_taste_axes view, the my_taste_weights and taste_scores helpers, and
-- search_recipes with the for_you sort.
-- Spec: docs/specs/0081-taste-based-discovery/index.md
--
-- search_recipes is copied unchanged from its latest migration
-- (20261201120000_gear_search.sql, checked against the live definition on
-- 2026-12-04), adding only the for_you sort key, the tastes CTE, and one
-- order by term. The argument list and return type are unchanged, so it is
-- a create or replace and the grants stay.
--
-- user_taste_profile is granted select to anon (no writes), like user_gear:
-- search_recipes is security invoker, anon can call it, and it reaches this
-- table through taste_scores, so without the grant every anon search would
-- fail. There is no anon policy, so anon always reads zero rows.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261204120000_taste_profile_down.sql.
-- Checks: supabase/tests/taste_profile_check.sql.

begin;

-- 1. The profile (AC-1, AC-6). A row exists means the quiz was taken; reset
-- deletes it. "Strong" is stored in boozy.
create table public.user_taste_profile (
  user_id uuid primary key references auth.users (id) on delete cascade,
  sweet smallint not null default 0 check (sweet between -2 and 2),
  sour smallint not null default 0 check (sour between -2 and 2),
  bitter smallint not null default 0 check (bitter between -2 and 2),
  boozy smallint not null default 0 check (boozy between -2 and 2),
  refreshing smallint not null default 0 check (refreshing between -2 and 2),
  fruity smallint not null default 0 check (fruity between -2 and 2),
  spicy smallint not null default 0 check (spicy between -2 and 2),
  creamy smallint not null default 0 check (creamy between -2 and 2),
  updated_at timestamptz not null default now()
);

create trigger user_taste_profile_set_updated_at
  before update on public.user_taste_profile
  for each row execute function public.set_updated_at();

alter table public.user_taste_profile enable row level security;

create policy user_taste_profile_select on public.user_taste_profile
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy user_taste_profile_insert on public.user_taste_profile
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_taste_profile_update on public.user_taste_profile
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy user_taste_profile_delete on public.user_taste_profile
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

revoke all on public.user_taste_profile from public, anon, authenticated;
grant select, insert, update, delete on public.user_taste_profile to authenticated;
grant select on public.user_taste_profile to anon;
grant all on public.user_taste_profile to service_role;

-- 2. tags.taste_axis (AC-19). Only taste tags carry an axis. The eight core
-- tags map to themselves; the reviewed synonym seed is build task 3.
alter table public.tags add column taste_axis text;

alter table public.tags
  add constraint tags_taste_axis_check
  check (
    taste_axis is null
    or (kind = 'taste'
        and taste_axis in ('sweet', 'sour', 'bitter', 'boozy', 'refreshing', 'fruity', 'spicy', 'creamy'))
  );

comment on column public.tags.taste_axis is
  'Spec 0081: which of the eight quiz tastes this taste tag counts as, or null (ignored by ranking).';

update public.tags
set taste_axis = normalized_name
where kind = 'taste'
  and normalized_name in ('sweet', 'sour', 'bitter', 'boozy', 'refreshing', 'fruity', 'spicy', 'creamy');

-- 3. A recipe's mapped taste axes, one definition for every ranking function.
create view public.recipe_taste_axes
with (security_invoker = true)
as
select distinct rt.recipe_id, t.taste_axis as axis
from public.recipe_tags rt
join public.tags t on t.id = rt.tag_id
where t.kind = 'taste'
  and t.taste_axis is not null;

revoke all on public.recipe_taste_axes from public, anon, authenticated;
grant select on public.recipe_taste_axes to anon, authenticated, service_role;

-- 4. The caller's eight values as rows, boozy left out in mocktails only mode
-- (AC-9). Zero rows with no session or no profile. Never takes a user id.
create function public.my_taste_weights(mocktails_only boolean default false)
returns table (axis text, weight smallint)
language sql
stable
security invoker
set search_path = ''
as $$
  select v.axis, v.weight
  from public.user_taste_profile p
  cross join lateral (
    values ('sweet', p.sweet), ('sour', p.sour), ('bitter', p.bitter), ('boozy', p.boozy),
           ('refreshing', p.refreshing), ('fruity', p.fruity), ('spicy', p.spicy), ('creamy', p.creamy)
  ) as v (axis, weight)
  where p.user_id = (select auth.uid())
    and not (my_taste_weights.mocktails_only and v.axis = 'boozy');
$$;

-- 5. The single home of the taste score: per recipe with mapped axes, the
-- mean of weight / 2 over its axes, in [-1, 1]. Neutral axes count in the
-- divisor. Zero rows when the caller has no profile, so callers left join
-- and coalesce to 0.
create function public.taste_scores(mocktails_only boolean default false)
returns table (recipe_id uuid, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  with w as (
    select mw.axis, mw.weight
    from public.my_taste_weights(taste_scores.mocktails_only) mw
  )
  select a.recipe_id,
         (sum(coalesce(w.weight, 0) / 2.0) / count(*))::real as score
  from public.recipe_taste_axes a
  left join w on w.axis = a.axis
  where exists (select 1 from w)
    and not (taste_scores.mocktails_only and a.axis = 'boozy')
  group by a.recipe_id;
$$;

revoke execute on function public.my_taste_weights(boolean) from public;
revoke execute on function public.taste_scores(boolean) from public;
grant execute on function public.my_taste_weights(boolean) to anon, authenticated, service_role;
grant execute on function public.taste_scores(boolean) to anon, authenticated, service_role;

-- 6. search_recipes gains the for_you sort (AC-10, AC-15, AC-16).
create or replace function public.search_recipes(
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
  -- Any value other than exactly 'az' or 'for_you' is Popular (AC-14, same
  -- rule as parseSearchSort). resolve_locale returns null for English.
  sort_key as (
    select (select rl.locale from resolved_locale rl) as loc,
           search_recipes.sort_order = 'az' as az,
           search_recipes.sort_order = 'for_you' as for_you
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
  ),
  -- Spec 0081 AC-10: the caller's taste score per recipe, only for For you.
  -- The uncorrelated where is a one time filter, so Popular and A to Z never
  -- run taste_scores. No session or no profile returns zero rows, so every
  -- score is 0 and For you equals Popular (AC-15). Taste only orders (AC-16).
  tastes as (
    select ts.recipe_id, ts.score
    from public.taste_scores(search_recipes.mocktails_only) ts
    where (select sk.for_you from sort_key sk)
  )
  select c.id, c.name, c.image_url, c.alcoholic_status, c.base_name,
         c.missing_tool, c.missing_glass_family,
         -- AC-11: rows the gear filter removed from the whole unpaged result.
         (select count(*) from flagged f where f.gear_hidden)::integer as hidden_by_gear
  from flagged c
  cross join sort_key s
  left join tastes t on t.recipe_id = c.id
  where not c.gear_hidden
  -- Popular: every A to Z term is null, so this is the pre 0061 order exactly
  -- (AC-3). A to Z: match bucket, then the displayed name under the locale's
  -- ICU collation (AC-4 to AC-6). COLLATE needs a literal, hence one term per
  -- locale; only one is ever non null. Keep in sync with SUPPORTED_LOCALES.
  order by
    c.match_bucket asc,
    -- For you: taste score after the match bucket (spec 0081 AC-10); null
    -- for Popular and A to Z, so it never changes their order.
    case when s.for_you then coalesce(t.score, 0) end desc,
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

notify pgrst, 'reload schema';

commit;
