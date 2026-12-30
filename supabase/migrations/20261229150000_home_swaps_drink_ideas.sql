-- Spec 0111 slice 3: "(you have X)" labels in drink ideas.
-- Spec: docs/specs/0111-swaps-for-home-users/index.md
--
-- match_recipes_to_pantry replaced in place (same signature, same columns)
-- from 20261226120000_strainer_muddler_gear_drink_ideas.sql, the latest
-- definition. Everything up to the final select is unchanged. The final
-- select now pages first (the same order, limit, and offset as before), then
-- adds an optional owned_swap { id, name } to each item of the chosen missing
-- list (AC-8). owned_swap is never read by the ratio, filter, order, or
-- paging, so the rows and their order are identical to before.
-- Stays security invoker, stable, set search_path = ''; grants restated.
--
-- Rollback: supabase/rollbacks/20261229150000_home_swaps_drink_ideas_down.sql
-- Parity:   docs/specs/0111-swaps-for-home-users/parity-check.sql (run before and after)

begin;

create or replace function public.match_recipes_to_pantry(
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
  missing_tools text[],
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
      -- Spec 0094 AC-6: the missing tools, in order: the method's tool the
      -- user lacks (spec 0075 AC-3 rule, a shaker also covers the mixing
      -- glass), then strainer, then muddler when extra_tools needs it and the
      -- user lacks it. null when nothing is missing (never {}), and null when
      -- tools is null (gr.tools is already null when use_gear is false). A
      -- null extra_tools needs neither.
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
      end as gear_missing_tools,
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
  -- AC-7 (spec 0075), spec 0094 AC-6: with only_my_gear on and tools set, a
  -- recipe missing any tool is hidden (and counted once), before limit and
  -- offset. Glass never hides.
  flagged as (
    select
      c.*,
      case when c.chosen_version = 'original' then c.missing_count else c.mock_missing_count end
        as chosen_missing_count,
      case when c.chosen_version = 'original' then c.orig_missing_ingredients else c.mock_missing_ingredients end
        as chosen_missing_ingredients,
      (c.gear_only_my_gear and c.gear_missing_tools is not null) as gear_hidden
    from chosen c
  ),
  -- The page exactly as before: same filter, order, limit, and offset.
  page as (
    select
      f.id, f.name, f.image_url, f.alcoholic_status,
      (f.chosen_missing_count::real / f.total_count::real) as page_missing_ratio,
      f.chosen_missing_ingredients,
      f.base_name,
      f.gear_missing_tools, f.gear_missing_glass_family,
      -- AC-11 (spec 0075): rows the gear filter removed from the whole unpaged result.
      (select count(*) from flagged h where h.gear_hidden)::integer as page_hidden_by_gear,
      f.chosen_version,
      row_number() over (
        order by (case when has_taste_profile then f.chosen_missing_count end) asc nulls first,
                 f.taste_score desc nulls last,
                 (f.chosen_missing_count::real / f.total_count::real) asc, f.name asc, f.id asc
      ) as page_order
    from flagged f
    where not f.gear_hidden
    order by (case when has_taste_profile then f.chosen_missing_count end) asc nulls first,
             f.taste_score desc nulls last,
             (f.chosen_missing_count::real / f.total_count::real) asc, f.name asc, f.id asc
    limit least(greatest(page_limit, 1), 50)
    offset greatest(page_offset, 0)
  )
  select pg.id, pg.name, pg.image_url, pg.alcoholic_status,
         pg.page_missing_ratio,
         -- Spec 0111 AC-8: each missing item keeps its order and gains
         -- owned_swap when the caller owns a reviewed swap for it.
         (
           select coalesce(
             jsonb_agg(
               case
                 when os.swap_id is null then m.item
                 else m.item || jsonb_build_object(
                   'owned_swap', jsonb_build_object('id', os.swap_id, 'name', os.swap_name)
                 )
               end
               order by m.ord
             ),
             '[]'::jsonb
           )
           from jsonb_array_elements(pg.chosen_missing_ingredients) with ordinality as m(item, ord)
           left join lateral (
             -- The lowest ranked swap that passes every AC-8 rule.
             select si.id as swap_id, coalesce(sit.name, si.name) as swap_name
             from public.ingredient_substitutes s
             join public.ingredients oi
               on oi.id = s.ingredient_id
               and oi.substitutes_reviewed_at is not null
             join public.ingredients si on si.id = s.substitute_ingredient_id
             -- In the caller's pantry, under the mocktails only visibility rule.
             join public.pantry_items p
               on p.ingredient_id = si.id
               and p.user_id = auth.uid()
               and (not match_recipes_to_pantry.mocktails_only
                    or p.ingredient_id in (select v.id from public.mocktail_visible_ingredients v))
             left join public.ingredient_translations sit
               on sit.ingredient_id = si.id and sit.locale = resolved_locale
             where s.ingredient_id = (m.item ->> 'id')::uuid
               -- Not itself a line of the same recipe.
               and not exists (
                 select 1 from public.recipe_ingredients x
                 where x.recipe_id = pg.id and x.ingredient_id = si.id
               )
               -- Never alcohol for a mocktail match, an alcohol free recipe,
               -- or mocktails only mode (null category counts as alcohol).
               and not (
                 (pg.chosen_version = 'mocktail'
                  or pg.alcoholic_status = 'non_alcoholic'
                  or match_recipes_to_pantry.mocktails_only)
                 and public.is_alcoholic_category(si.category)
               )
             order by s.rank
             limit 1
           ) os on true
         ),
         pg.base_name,
         pg.gear_missing_tools, pg.gear_missing_glass_family,
         pg.page_hidden_by_gear,
         pg.chosen_version
  from page pg
  order by pg.page_order;
end;
$function$;

revoke execute on function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean) from public;
grant execute on function public.match_recipes_to_pantry(real, integer, integer, text, boolean, boolean)
  to anon, authenticated, service_role;

commit;
