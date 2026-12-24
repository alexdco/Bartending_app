-- Hand run database checks for spec 0077 (home bar starter kit), build task 1.
-- Paste into the Supabase SQL editor after applying
-- 20261202120000_starter_kit_catalog.sql.
--
-- Spec 0095 (public starter kit page) changed check 4: after
-- 20261215120000_starter_kit_catalog_public_read.sql the function no longer
-- needs a session, so check 4 calls it as anon with no JWT and expects the
-- same payload as the session call.
--
-- Runs inside begin ... rollback. It fakes a session for checks 1 to 3, so
-- nothing is written. Each query returns rows you read: 1, 2, and 4 should
-- each show match = true, 3 should return no rows.
-- Specs: docs/specs/0077-home-bar-starter-kit/index.md,
-- docs/specs/0095-public-starter-kit-page/index.md

begin;

-- Any uuid works: the catalog reads only public tables.
select set_config('request.jwt.claims',
  '{"sub":"00000000-0000-0000-0000-000000000077","role":"authenticated"}', true);
set local role authenticated;

-- 1. Bar kit recipe count equals a direct count of live recipes with at least
--    one non staple alcoholic line (AC-2).
with rpc as (
  select jsonb_array_length(public.starter_kit_catalog('en', false) -> 'recipes') as n
), direct as (
  select count(distinct r.id) as n
  from public.recipes r
  join public.recipe_ingredients ri on ri.recipe_id = r.id
  join public.ingredients i on i.id = ri.ingredient_id
  where r.deleted_at is null
    and not i.is_staple
    and public.is_alcoholic_category(i.category)
)
select 'bar recipe count' as check_name, rpc.n as rpc_count, direct.n as direct_count,
       rpc.n = direct.n as match
from rpc, direct;

-- 2. Mocktail kit recipe count equals a direct count over the views (AC-3).
with rpc as (
  select jsonb_array_length(public.starter_kit_catalog('en', true) -> 'recipes') as n
), direct as (
  select count(distinct ms.id) as n
  from public.mocktail_safe_recipes ms
  join public.recipe_ingredients ri on ri.recipe_id = ms.id
  join public.ingredients i on i.id = ri.ingredient_id
  where not i.is_staple
    and i.id in (select v.id from public.mocktail_visible_ingredients v)
)
select 'mocktail recipe count' as check_name, rpc.n as rpc_count, direct.n as direct_count,
       rpc.n = direct.n as match
from rpc, direct;

-- 3. Two returned ingredients sharing a display name would look like duplicate
--    kit rows. Expect no rows (any locale you care about can be swapped in).
select mode, ing ->> 'name' as display_name, count(*) as how_many,
       array_agg(ing ->> 'id') as ingredient_ids
from (
  select 'bar' as mode, jsonb_array_elements(public.starter_kit_catalog('en', false) -> 'ingredients') as ing
  union all
  select 'mocktail', jsonb_array_elements(public.starter_kit_catalog('en', true) -> 'ingredients')
) t
group by mode, ing ->> 'name'
having count(*) > 1;

-- 4. Spec 0095 AC-12: with no session (anon role, no JWT) the catalog equals
--    the session call, for both kits. The session payloads are captured first.
create temp table session_catalog on commit drop as
select false as mocktails_only, public.starter_kit_catalog('en', false) as payload
union all
select true, public.starter_kit_catalog('en', true);
grant select on session_catalog to anon;

reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select 'no session equals session' as check_name, s.mocktails_only,
       jsonb_array_length(s.payload -> 'recipes') as session_recipes,
       jsonb_array_length(public.starter_kit_catalog('en', s.mocktails_only) -> 'recipes')
         as anon_recipes,
       public.starter_kit_catalog('en', s.mocktails_only) = s.payload as match
from session_catalog s
order by s.mocktails_only;

rollback;
