-- Rollback for 20261206210000_food_pairing_auto.sql, in one transaction:
-- restores apply_recipe_pairings and admin_set_recipe_pairings as
-- 20261206130000_food_pairings.sql defined them (so nothing references the
-- new column), drops apply_auto_recipe_pairings, the two checks, and the two
-- columns. Auto picks already written stay as ordinary rows; set
-- pairings_reviewed_at = null on them first if you want them proposed again.
-- Run cron.unschedule('auto-pair-recipes') and delete the Edge Function first.
-- Spec: docs/specs/0085-food-pairing-suggestions/index.md (Migration plan)

begin;

-- The reviewed script's bulk write (AC-8). Validates the whole payload first;
-- one bad row rejects everything (22023). For each listed recipe it replaces
-- the whole set in array order and stamps pairings_reviewed_at, including
-- recipes left with no foods.
create or replace function public.apply_recipe_pairings(proposals jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  bad_count int;
begin
  perform pg_advisory_xact_lock(hashtext('apply_recipe_pairings'));

  if proposals is null or jsonb_typeof(proposals) <> 'array' then
    raise exception 'apply_recipe_pairings: proposals must be a JSON array'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements(proposals) e
    where jsonb_typeof(e) <> 'object'
      or jsonb_typeof(e -> 'id') is distinct from 'string'
      or (e ->> 'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(e -> 'food_ids') is distinct from 'array'
      or exists (
        select 1 from jsonb_array_elements(e -> 'food_ids') f
        where jsonb_typeof(f) <> 'string'
      )
  ) then
    raise exception 'apply_recipe_pairings: every proposal must be { id: uuid, food_ids: string[] }'
      using errcode = '22023';
  end if;

  create temporary table pg_temp.proposed_pairing_sets on commit drop as
  select (e ->> 'id')::uuid as recipe_id, jsonb_array_length(e -> 'food_ids') as food_count
  from jsonb_array_elements(proposals) e;

  create temporary table pg_temp.proposed_pairing_rows on commit drop as
  select (e ->> 'id')::uuid as recipe_id, f.ord::smallint as position, f.food_id
  from jsonb_array_elements(proposals) e
  cross join lateral jsonb_array_elements_text(e -> 'food_ids') with ordinality as f (food_id, ord);

  if (select count(*) from pg_temp.proposed_pairing_sets)
    <> (select count(distinct recipe_id) from pg_temp.proposed_pairing_sets) then
    raise exception 'apply_recipe_pairings: a recipe is listed twice'
      using errcode = '22023';
  end if;

  select count(*) into bad_count
  from pg_temp.proposed_pairing_sets s
  left join public.recipes r on r.id = s.recipe_id and r.deleted_at is null
  where r.id is null;

  if bad_count > 0 then
    raise exception 'apply_recipe_pairings: % unknown or deleted recipe id(s)', bad_count
      using errcode = '22023';
  end if;

  select count(*) into bad_count
  from pg_temp.proposed_pairing_sets s
  where s.food_count = 1 or s.food_count > 3;

  if bad_count > 0 then
    raise exception 'apply_recipe_pairings: % recipe(s) have a count other than 0, 2, or 3', bad_count
      using errcode = '22023';
  end if;

  if exists (
    select 1 from pg_temp.proposed_pairing_rows
    group by recipe_id, food_id
    having count(*) > 1
  ) then
    raise exception 'apply_recipe_pairings: the same food is listed twice on one recipe'
      using errcode = '22023';
  end if;

  select count(*) into bad_count
  from pg_temp.proposed_pairing_rows p
  left join public.pairing_foods f on f.id = p.food_id
  where f.id is null;

  if bad_count > 0 then
    raise exception 'apply_recipe_pairings: % unknown food id(s)', bad_count
      using errcode = '22023';
  end if;

  -- Same row lock the admin save takes, so the two never interleave.
  perform 1
  from public.recipes r
  where r.id in (select recipe_id from pg_temp.proposed_pairing_sets)
  order by r.id
  for update;

  delete from public.recipe_food_pairings p
  where p.recipe_id in (select recipe_id from pg_temp.proposed_pairing_sets);

  insert into public.recipe_food_pairings (recipe_id, position, food_id)
  select recipe_id, position, food_id
  from pg_temp.proposed_pairing_rows;

  update public.recipes r
  set pairings_reviewed_at = now()
  where r.id in (select recipe_id from pg_temp.proposed_pairing_sets);
end;
$$;

revoke execute on function public.apply_recipe_pairings(jsonb) from public, anon, authenticated;
grant execute on function public.apply_recipe_pairings(jsonb) to service_role;

-- The web admin form's write (AC-9). Array order is position; '{}' means
-- reviewed, none.
create or replace function public.admin_set_recipe_pairings(p_recipe_id uuid, p_food_ids text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = (select auth.uid())
      and up.is_admin
  ) then
    raise exception 'not authorized';
  end if;

  if p_food_ids is null or array_position(p_food_ids, null) is not null then
    raise exception 'food ids must be a list with no empty entries'
      using errcode = '22023';
  end if;

  if coalesce(array_ndims(p_food_ids), 1) <> 1 then
    raise exception 'food ids must be a flat list'
      using errcode = '22023';
  end if;

  v_count := cardinality(p_food_ids);

  if v_count = 1 or v_count > 3 then
    raise exception 'a recipe has 0, 2, or 3 food pairings'
      using errcode = '22023';
  end if;

  if (select count(distinct f) from unnest(p_food_ids) f) <> v_count then
    raise exception 'the same food is listed twice'
      using errcode = '22023';
  end if;

  if exists (
    select 1 from unnest(p_food_ids) f
    where not exists (select 1 from public.pairing_foods pf where pf.id = f)
  ) then
    raise exception 'unknown food id'
      using errcode = '22023';
  end if;

  -- Two admin saves on one recipe run one after the other.
  perform 1
  from public.recipes r
  where r.id = p_recipe_id
    and r.deleted_at is null
  for update;

  if not found then
    raise exception 'recipe not found: %', p_recipe_id
      using errcode = '22023';
  end if;

  delete from public.recipe_food_pairings p where p.recipe_id = p_recipe_id;

  insert into public.recipe_food_pairings (recipe_id, position, food_id)
  select p_recipe_id, f.ord::smallint, f.food_id
  from unnest(p_food_ids) with ordinality as f (food_id, ord);

  update public.recipes r
  set pairings_reviewed_at = now()
  where r.id = p_recipe_id;
end;
$$;

revoke all on function public.admin_set_recipe_pairings(uuid, text[]) from public, anon;
grant execute on function public.admin_set_recipe_pairings(uuid, text[]) to authenticated;

drop function public.apply_auto_recipe_pairings(jsonb);

alter table public.recipes
  drop constraint recipes_pairings_source_reviewed_check,
  drop constraint recipes_pairings_source_check;

alter table public.recipes
  drop column pairings_source,
  drop column pairings_attempted_at;

comment on column public.recipes.pairings_reviewed_at is
  'When a reviewed pairing write last ran for this recipe (spec 0085). Null = never reviewed; the default propose run picks it up.';

commit;
