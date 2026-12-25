-- Mocktail version beyond the recipe page (spec 0097 build plan step 1:
-- AC-1, AC-3, AC-5, AC-7, AC-8, AC-11).
--
-- 1. mocktail_version_recipes: the one SQL definition of "has a full
--    mocktail version" (AC-1). Computed live, no stored flag. Its client
--    twin is hasFullMocktailVersion in packages/shared/src/mocktailVersion.ts.
-- 2. mocktail_version_available(): true when the view has any row (AC-5).
-- 3. search_recipes gains a trailing mocktail_version_only boolean (AC-3).
--    Body rebuilt from the live definition (the same as the restored
--    20261214150000_strainer_muddler_gear_search.sql), so the strainer and
--    muddler change stays.
-- 4. match_recipes_to_pantry gains a mocktail match and a version column
--    (AC-7, AC-8). Body rebuilt from the live definition, which still returns
--    missing_tool text (spec 0094 migration B has not run), so that column is
--    kept as is.
-- 5. party_plan_drinks.as_mocktail (AC-11).
-- 6. fetch_shared_party_plan returns as_mocktail in each drinks item (AC-11).
--
-- Rollback: supabase/rollbacks/20261217120000_mocktail_version_beyond_recipe_down.sql
-- Check:    supabase/tests/mocktail_version_beyond_recipe_check.sql
-- Spec:     docs/specs/0097-mocktail-version-beyond-recipe-page/index.md

begin;

-- 1. The view (AC-1) -----------------------------------------------------------
-- Not deleted, not mocktail safe, at least one alcoholic line (null category
-- and staples included), and every alcoholic line's ingredient has at least
-- one substitute that is not alcoholic under the same helper. That is the
-- same rule as isMocktailEligible plus buildMocktailVersion(...).fullyAlcoholFree
-- over fetch_recipe_detail's na_swaps (top 3 non alcoholic swaps by rank: any
-- non alcoholic swap means the top 3 is not empty).

create view public.mocktail_version_recipes
with (security_invoker = true)
as
  select r.id
  from public.recipes r
  where r.deleted_at is null
    and r.id not in (select ms.id from public.mocktail_safe_recipes ms)
    and exists (
      select 1
      from public.recipe_ingredients ri
      join public.ingredients i on i.id = ri.ingredient_id
      where ri.recipe_id = r.id
        and public.is_alcoholic_category(i.category)
    )
    and not exists (
      select 1
      from public.recipe_ingredients ri
      join public.ingredients i on i.id = ri.ingredient_id
      where ri.recipe_id = r.id
        and public.is_alcoholic_category(i.category)
        and not exists (
          select 1
          from public.ingredient_substitutes s
          join public.ingredients si on si.id = s.substitute_ingredient_id
          where s.ingredient_id = ri.ingredient_id
            and not public.is_alcoholic_category(si.category)
        )
    );

comment on view public.mocktail_version_recipes is
  'Spec 0097 AC-1. Recipes with a full mocktail version: every alcoholic line has a non alcoholic swap. '
  'Mirrors hasFullMocktailVersion in packages/shared; supabase/tests/mocktail_version_beyond_recipe_check.sql keeps them in step.';

-- Same read only grants as mocktail_safe_recipes.
revoke all on public.mocktail_version_recipes from public, anon, authenticated;
grant select on public.mocktail_version_recipes to anon, authenticated, service_role;

-- 2. Availability (AC-5) -------------------------------------------------------

create function public.mocktail_version_available()
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (select 1 from public.mocktail_version_recipes);
$$;

comment on function public.mocktail_version_available() is
  'Spec 0097 AC-5. True when any recipe has a full mocktail version, so the search chip can show.';

revoke all on function public.mocktail_version_available() from public;
grant execute on function public.mocktail_version_available() to anon, authenticated, service_role;

-- 3. search_recipes with mocktail_version_only (AC-3) --------------------------

drop function public.search_recipes(text, text, integer, integer, text, text, boolean, boolean);

create function public.search_recipes(
  query text default ''::text,
  status_filter text default null::text,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  sort_order text default 'popular'::text,
  mocktails_only boolean default false,
  use_gear boolean default false,
  mocktail_version_only boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text,
  missing_tools text[],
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
  -- Spec 0056 AC-12 and spec 0091: a merged duplicate's old name finds the
  -- kept recipe. Candidates are the English merge aliases (every locale) plus
  -- the hidden recipe's stored translated name in the caller's locale, read
  -- through the merge_alias_names definer helper (soft deleted recipes are
  -- hidden from the caller by recipes_select). null locale (English) adds
  -- nothing from the helper.
  alias_candidates as (
    select ra.recipe_id, ra.alias
    from public.recipe_aliases ra
    where ra.source = 'merge'
    union all
    select m.recipe_id, m.alias
    from public.merge_alias_names((select locale from resolved_locale)) m
  ),
  -- Trigram rule and rank as name_trgm_matches, or for a CJK query the folded
  -- substring rule and rank of name_cjk_matches. A recipe with several
  -- matching old names takes its best one.
  alias_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           max(
             case
               -- CJK first, so CJK matches rank like name_cjk_matches.
               when (select active from cjk_query)
                    and strpos(public.search_fold(ac.alias), (select folded from cjk_query)) > 0
                 then case when starts_with(public.search_fold(ac.alias), (select folded from cjk_query))
                           then 1.0 else 0.5 end
               else extensions.word_similarity(query, ac.alias)
             end
           )::real as rank,
           r.fame_score,
           r.name as base_name
    from alias_candidates ac
    join public.recipes r on r.id = ac.recipe_id
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and (
        query operator(extensions.<%) ac.alias
        or ((select active from cjk_query)
            and strpos(public.search_fold(ac.alias), (select folded from cjk_query)) > 0)
      )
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
  -- Spec 0094 AC-6: missing_tools lists, in order, the method's tool the
  -- user lacks (spec 0075 AC-3: a shaker also covers the mixing glass), then
  -- strainer, then muddler when recipes.extra_tools holds it and the user
  -- doesn't own it. Nothing substitutes for either (AC-5). Null when tools is
  -- null (unset, no row, or use_gear off) and when nothing is missing, never
  -- '{}'. A null extra_tools adds nothing. Spec 0075 AC-6: a glass family is
  -- missing when glass_families is set and lacks the recipe's family.
  labelled as (
    select c.*,
           case when gr.tools is not null then
             nullif(array_remove(array[
               (case
                  when public.required_tool_of(r.method) is null then null
                  when public.required_tool_of(r.method) = any (gr.tools) then null
                  when public.required_tool_of(r.method) = 'mixing_glass'
                       and 'shaker' = any (gr.tools) then null
                  else public.required_tool_of(r.method)
                end)::text,
               (case when 'strainer' = any (coalesce(r.extra_tools, '{}'::text[]))
                      and not ('strainer' = any (gr.tools)) then 'strainer' end)::text,
               (case when 'muddler' = any (coalesce(r.extra_tools, '{}'::text[]))
                      and not ('muddler' = any (gr.tools)) then 'muddler' end)::text
             ], null), '{}'::text[])
           end as missing_tools,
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
    where (not search_recipes.mocktails_only
           or c.id in (select ms.id from public.mocktail_safe_recipes ms))
      -- Spec 0097 AC-3: the "Mocktail versions" chip, also before limit and
      -- offset, so hidden_by_gear counts only within these results.
      and (not search_recipes.mocktail_version_only
           or c.id in (select mv.id from public.mocktail_version_recipes mv))
  ),
  -- Spec 0075 AC-7, spec 0094 AC-6: with only_my_gear on and tools set, a
  -- recipe missing any tool is hidden, before limit and offset, and counted
  -- once however many tools it lacks. Glass never hides.
  flagged as (
    select l.*, (l.only_my_gear and l.missing_tools is not null) as gear_hidden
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
         c.missing_tools, c.missing_glass_family,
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

revoke execute on function public.search_recipes(text, text, integer, integer, text, text, boolean, boolean, boolean) from public;
grant execute on function public.search_recipes(text, text, integer, integer, text, text, boolean, boolean, boolean)
  to anon, authenticated, service_role;

-- 4. match_recipes_to_pantry with the mocktail match (AC-7, AC-8) ---------------

drop function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean);

create function public.match_recipes_to_pantry(
  max_ratio real default 0.25,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  mocktails_only boolean default false,
  use_gear boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  missing_ratio real,
  missing_ingredients jsonb,
  base_name text,
  missing_tool text,
  missing_glass_family text,
  hidden_by_gear integer,
  version text
)
language plpgsql
stable
set search_path = ''
as $function$
declare
  resolved_locale text;
  has_taste_profile boolean;
begin
  if auth.uid() is null then
    raise exception 'no active session' using errcode = '28000';
  end if;

  resolved_locale := public.resolve_locale(locale);

  -- Spec 0081 AC-13: gates both taste order terms. Without a profile they
  -- are null for every row, so the order is exactly today's (AC-15).
  has_taste_profile := exists (
    select 1 from public.my_taste_weights(match_recipes_to_pantry.mocktails_only)
  );

  return query
  with recipe_totals as (
    -- total_count still counts every line, so "x of y" describes the whole
    -- recipe; a recipe made only of staples is excluded below.
    select
      ri.recipe_id,
      count(*) as total_count,
      count(*) filter (where not i.is_staple) as non_staple_count
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    group by ri.recipe_id
  ),
  recipe_missing as (
    select
      ri.recipe_id,
      count(*) filter (where pi.ingredient_id is null and not i.is_staple) as missing_count,
      jsonb_agg(
        jsonb_build_object('id', i.id, 'name', coalesce(it.name, i.name))
        order by coalesce(it.name, i.name) asc
      ) filter (where pi.ingredient_id is null and not i.is_staple) as missing_ingredients
    from public.recipe_ingredients ri
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = resolved_locale
    left join public.pantry_items pi
      on pi.ingredient_id = ri.ingredient_id
      and pi.user_id = auth.uid()
      -- Spec 0063 AC-7: in the mode, pantry rows outside the visible
      -- ingredients are ignored by matching.
      and (not match_recipes_to_pantry.mocktails_only
           or pi.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
    group by ri.recipe_id
  ),
  -- Spec 0097 AC-7: one row per line of a recipe in mocktail_version_recipes,
  -- never in mocktails only mode (AC-2). swap_owned: the caller owns one of
  -- the line's top 3 non alcoholic swaps by rank, the same swaps
  -- fetch_recipe_detail returns in na_swaps.
  mocktail_lines as (
    select
      ri.recipe_id,
      i.id as line_ingredient_id,
      coalesce(it.name, i.name) as line_name,
      public.is_alcoholic_category(i.category) as alcoholic,
      i.is_staple as staple,
      (pi.ingredient_id is not null) as owned,
      exists (
        select 1
        from (
          select s.substitute_ingredient_id
          from public.ingredient_substitutes s
          join public.ingredients si on si.id = s.substitute_ingredient_id
          where s.ingredient_id = ri.ingredient_id
            and not public.is_alcoholic_category(si.category)
          order by s.rank
          limit 3
        ) top
        join public.pantry_items p
          on p.ingredient_id = top.substitute_ingredient_id
          and p.user_id = auth.uid()
      ) as swap_owned
    from public.recipe_ingredients ri
    join public.mocktail_version_recipes mv on mv.id = ri.recipe_id
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = resolved_locale
    left join public.pantry_items pi
      on pi.ingredient_id = ri.ingredient_id
      and pi.user_id = auth.uid()
    where not match_recipes_to_pantry.mocktails_only
  ),
  -- An alcoholic line (staples included) is covered only by an owned swap;
  -- owning the original spirit doesn't count. A non alcoholic line is covered
  -- when owned or a staple, as today, and only those can be missing.
  mocktail_missing as (
    select
      ml.recipe_id,
      count(*) filter (where ml.alcoholic and not ml.swap_owned) as uncovered_alcoholic,
      count(*) filter (where not ml.alcoholic and not ml.staple and not ml.owned) as mock_missing_count,
      jsonb_agg(
        jsonb_build_object('id', ml.line_ingredient_id, 'name', ml.line_name)
        order by ml.line_name asc
      ) filter (where not ml.alcoholic and not ml.staple and not ml.owned) as mock_missing_ingredients
    from mocktail_lines ml
    group by ml.recipe_id
  ),
  -- Spec 0075: the caller's gear, one row. No user_gear row, use_gear
  -- false, or a null group: that group is unset and labels nothing (AC-5).
  gear as (
    select g.tools, g.glass_families, coalesce(g.only_my_gear, false) as only_my_gear
    from (select 1) as one
    left join public.user_gear g
      on match_recipes_to_pantry.use_gear
      and g.user_id = (select auth.uid())
  ),
  scored as (
    select
      r.id,
      coalesce(rt.name, r.name) as name,
      r.image_url,
      r.alcoholic_status,
      rt2.total_count,
      rm.missing_count,
      coalesce(rm.missing_ingredients, '[]'::jsonb) as orig_missing_ingredients,
      mm.mock_missing_count,
      coalesce(mm.mock_missing_ingredients, '[]'::jsonb) as mock_missing_ingredients,
      (
        (rm.missing_count::real / rt2.total_count::real) <= max_ratio
        or rm.missing_count = 1
      ) as orig_ok,
      coalesce(
        mm.uncovered_alcoholic = 0
        and (
          (mm.mock_missing_count::real / rt2.total_count::real) <= max_ratio
          or mm.mock_missing_count = 1
        ),
        false
      ) as mock_ok,
      r.name as base_name,
      -- AC-3: a tool is missing when one is needed, tools is set, and the
      -- user lacks it; a shaker also covers the mixing glass.
      case
        when gr.tools is null then null
        when public.required_tool_of(r.method) is null then null
        when public.required_tool_of(r.method) = any (gr.tools) then null
        when public.required_tool_of(r.method) = 'mixing_glass'
             and 'shaker' = any (gr.tools) then null
        else public.required_tool_of(r.method)
      end as gear_missing_tool,
      -- AC-6: a glass family is missing when glass_families is set and
      -- lacks the recipe's family.
      case
        when gr.glass_families is null then null
        when public.glass_family_of(r.glass) = any (gr.glass_families) then null
        else public.glass_family_of(r.glass)
      end as gear_missing_glass_family,
      gr.only_my_gear as gear_only_my_gear,
      -- Spec 0081 AC-13: the profile gated taste score.
      case when has_taste_profile then coalesce(ts.score, 0) end as taste_score
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = resolved_locale
    join recipe_totals rt2 on rt2.recipe_id = r.id
    join recipe_missing rm on rm.recipe_id = r.id
    left join mocktail_missing mm on mm.recipe_id = r.id
    left join public.taste_scores(match_recipes_to_pantry.mocktails_only) ts
      on ts.recipe_id = r.id
    cross join gear gr
    where r.deleted_at is null
      and rt2.non_staple_count > 0
      -- Spec 0063 AC-5: filtered before limit and offset.
      and (not match_recipes_to_pantry.mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  ),
  -- Spec 0097 AC-8: keep a recipe when either version qualifies, once. Fewer
  -- missing lines wins, a tie goes to the original, and the ratio, missing
  -- list, and taste order term describe the winner.
  chosen as (
    select
      s.*,
      case
        when s.orig_ok and (not s.mock_ok or s.missing_count <= s.mock_missing_count)
          then 'original'
        else 'mocktail'
      end as chosen_version
    from scored s
    where s.orig_ok or s.mock_ok
  ),
  -- AC-7 (spec 0075): with only_my_gear on and tools set, a recipe needing a
  -- missing tool is hidden, before limit and offset. Glass never hides.
  flagged as (
    select
      c.*,
      case when c.chosen_version = 'original' then c.missing_count else c.mock_missing_count end
        as chosen_missing_count,
      case when c.chosen_version = 'original' then c.orig_missing_ingredients else c.mock_missing_ingredients end
        as chosen_missing_ingredients,
      (c.gear_only_my_gear and c.gear_missing_tool is not null) as gear_hidden
    from chosen c
  )
  select f.id, f.name, f.image_url, f.alcoholic_status,
         (f.chosen_missing_count::real / f.total_count::real) as missing_ratio,
         f.chosen_missing_ingredients,
         f.base_name,
         f.gear_missing_tool, f.gear_missing_glass_family,
         -- AC-11 (spec 0075): rows the gear filter removed from the whole unpaged result.
         (select count(*) from flagged h where h.gear_hidden)::integer,
         f.chosen_version
  from flagged f
  where not f.gear_hidden
  order by (case when has_taste_profile then f.chosen_missing_count end) asc nulls first,
           f.taste_score desc nulls last,
           (f.chosen_missing_count::real / f.total_count::real) asc, f.name asc, f.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
end;
$function$;

revoke execute on function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean) from public;
grant execute on function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean)
  to anon, authenticated, service_role;

-- 5. party_plan_drinks.as_mocktail (AC-11) --------------------------------------
-- A constant default, so no table rewrite. Owner RLS and the existing touch
-- trigger already cover it.

alter table public.party_plan_drinks
  add column as_mocktail boolean not null default false;

comment on column public.party_plan_drinks.as_mocktail is
  'Spec 0097 AC-11. Serve this drink as its full mocktail version (rank 1 swaps). No picks are stored.';

-- 6. fetch_shared_party_plan with as_mocktail (AC-11, AC-15) ---------------------
-- Return type unchanged (drinks is jsonb), so create or replace keeps grants.

create or replace function public.fetch_shared_party_plan(p_token text)
returns table (
  name text,
  party_date date,
  guest_count integer,
  drinks_per_guest integer,
  unit text,
  owner_display_name text,
  owned_plan_id uuid,
  cover_recipe_id uuid,
  cover_name text,
  cover_base_name text,
  drinks jsonb
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.name,
    p.party_date,
    p.guest_count,
    p.drinks_per_guest,
    p.unit,
    (select dn.display_name from public.get_display_names(array[p.user_id]) dn) as owner_display_name,
    case when p.user_id = (select auth.uid()) then p.id end as owned_plan_id,
    cover.id as cover_recipe_id,
    cover.name as cover_name,
    cover.name as cover_base_name,
    coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'recipe_id', d.recipe_id,
          'created_at', d.created_at,
          'servings_override', d.servings_override,
          'dilution_level', d.dilution_level,
          'custom_dilution_percent', d.custom_dilution_percent,
          'as_mocktail', d.as_mocktail
        )
        order by d.created_at, d.recipe_id
      )
      from public.party_plan_drinks d
      where d.plan_id = p.id
    ), '[]'::jsonb) as drinks
  from public.party_plans p
  left join lateral (
    select r.id, r.name
    from public.party_plan_drinks d
    join public.recipes r on r.id = d.recipe_id
    where d.plan_id = p.id
      and r.deleted_at is null
    order by d.created_at, d.recipe_id
    limit 1
  ) cover on true
  where p.id = public.party_plan_id_for_token(p_token);
$function$;

notify pgrst, 'reload schema';

commit;
