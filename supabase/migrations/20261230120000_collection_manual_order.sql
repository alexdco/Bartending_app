-- Spec 0112: manual order in a collection.
-- docs/specs/0112-collection-manual-order/index.md
--
-- Adds collection_recipes.position (ascending, smallest is the top),
-- backfilled from today's newest added first order so nothing moves. New
-- drinks land on top through a trigger; move_collection_recipe moves one
-- drink before a neighbor and renumbers the collection from 1. Every read of
-- a collection's drinks, both covers, and the copy now order by position.
-- Function signatures and return columns are unchanged, so clients already
-- in the field keep working.
--
-- Rule: every ON CONFLICT on collection_recipes names the primary key,
-- (collection_id, recipe_id). Postgres refuses a bare ON CONFLICT once the
-- deferrable unique constraint below exists.
--
-- Run by hand in the dashboard SQL editor. Undo:
-- supabase/rollbacks/20261230120000_collection_manual_order_down.sql
-- Checks: supabase/tests/collection_manual_order_check.sql

begin;

-- 1. The position column ------------------------------------------------------------

alter table public.collection_recipes add column position integer;

-- AC-1: today's order becomes the starting manual order.
update public.collection_recipes cr
set position = o.ord
from (
  select
    x.collection_id,
    x.recipe_id,
    row_number() over (
      partition by x.collection_id order by x.added_at desc, x.recipe_id
    )::integer as ord
  from public.collection_recipes x
) o
where o.collection_id = cr.collection_id
  and o.recipe_id = cr.recipe_id;

-- The default is only an "unset" sentinel, so generated insert types keep
-- position optional; collection_recipes_set_position replaces it.
alter table public.collection_recipes
  alter column position set default 0,
  alter column position set not null;

-- AC-10: one position per drink, none shared. Deferred to commit so a one
-- statement renumber can pass through duplicate values partway. Its index
-- also serves paging by (collection_id, position).
alter table public.collection_recipes
  add constraint collection_recipes_position_key
  unique (collection_id, position) deferrable initially deferred;

drop index public.collection_recipes_collection_id_added_at_idx;

comment on column public.collection_recipes.position is
  'Spec 0112: manual order, ascending, smallest is the top. Set only by '
  'collection_recipes_set_position, move_collection_recipe, and '
  'copy_shared_collection. May have gaps or go below 1; only relative order matters.';

-- 2. New drinks on top (AC-2) ----------------------------------------------------------
--
-- Fires after collection_recipes_enforce_limit (same timing triggers run in
-- name order), which locks the parent row for update, so two concurrent
-- adds cannot read the same minimum. Only the incoming sentinel 0 is
-- replaced; copy_shared_collection sends explicit positions from 1 up.

create function public.collection_recipes_set_position()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.position = 0 then
    select coalesce(min(cr.position), 1) - 1 into new.position
    from public.collection_recipes cr
    where cr.collection_id = new.collection_id;
  end if;
  return new;
end;
$$;

revoke all on function public.collection_recipes_set_position() from public, anon, authenticated;

create trigger collection_recipes_set_position
  before insert on public.collection_recipes
  for each row
  execute function public.collection_recipes_set_position();

-- 3. Move one drink (AC-4, AC-5, AC-6, AC-10) -----------------------------------------
--
-- Puts p_recipe_id right before p_before_recipe_id, or last when that is
-- null, then renumbers the collection densely from 1. A move relative to a
-- neighbor stays valid when the client sees only the visible drinks
-- (mocktails mode) or a slightly stale list.
--
-- Lock order: the drink rows first (in recipe_id order), then the collection
-- row. A remove takes the same order (delete the child, then its touch
-- trigger updates the parent), so the two cannot deadlock. Deleting the
-- whole collection locks parent first; a deadlock there aborts one side,
-- and the client's failed move path reloads the list.
--
-- security definer because clients have no update grant on
-- collection_recipes. A caller who isn't the owner gets the same not_found
-- as a missing collection, so ids can't be probed.

create function public.move_collection_recipe(
  p_collection_id uuid,
  p_recipe_id uuid,
  p_before_recipe_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (
    select 1 from public.collections c
    where c.id = p_collection_id and c.user_id = v_uid
  ) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  perform 1
  from public.collection_recipes cr
  where cr.collection_id = p_collection_id
  order by cr.recipe_id
  for update;

  perform 1 from public.collections c where c.id = p_collection_id for update;

  if not exists (
    select 1 from public.collection_recipes cr
    where cr.collection_id = p_collection_id and cr.recipe_id = p_recipe_id
  ) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_before_recipe_id is not null and not exists (
    select 1 from public.collection_recipes cr
    where cr.collection_id = p_collection_id and cr.recipe_id = p_before_recipe_id
  ) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_recipe_id = p_before_recipe_id then
    return;
  end if;

  -- Every other drink keeps its relative order at even sort keys; the moved
  -- drink takes the odd key just before its neighbor (or after the last).
  with others as (
    select
      cr.recipe_id,
      row_number() over (order by cr.position, cr.recipe_id) as ord
    from public.collection_recipes cr
    where cr.collection_id = p_collection_id
      and cr.recipe_id <> p_recipe_id
  ),
  anchor as (
    select coalesce(
      (select o.ord from others o where o.recipe_id = p_before_recipe_id),
      (select count(*) + 1 from others)
    ) as ord
  ),
  renumbered as (
    select
      k.recipe_id,
      row_number() over (order by k.sort_key)::integer as new_position
    from (
      select o.recipe_id, o.ord * 2 as sort_key from others o
      union all
      select p_recipe_id, (select a.ord from anchor a) * 2 - 1
    ) k
  )
  update public.collection_recipes cr
  set position = n.new_position
  from renumbered n
  where cr.collection_id = p_collection_id
    and cr.recipe_id = n.recipe_id
    and cr.position is distinct from n.new_position;

  -- AC-7: a move bumps the collection to the top of Saved.
  update public.collections
  set updated_at = now()
  where id = p_collection_id;
end;
$$;

revoke all on function public.move_collection_recipe(uuid, uuid, uuid) from public, anon;
grant execute on function public.move_collection_recipe(uuid, uuid, uuid) to authenticated;

-- 4. Reads ordered by position --------------------------------------------------------

-- AC-7: the Saved cover is the first visible drink in the manual order.
create or replace function public.fetch_collections(p_mocktails_only boolean default false)
returns table (
  id uuid,
  name text,
  visible_count integer,
  cover_image_url text,
  share_token text,
  updated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $function$
  select
    c.id,
    c.name,
    (
      select count(*)::integer
      from public.collection_recipes cr
      join public.recipes r on r.id = cr.recipe_id
      where cr.collection_id = c.id
        and (not p_mocktails_only
             or r.id in (select ms.id from public.mocktail_safe_recipes ms))
    ) as visible_count,
    (
      select r.image_url
      from public.collection_recipes cr
      join public.recipes r on r.id = cr.recipe_id
      where cr.collection_id = c.id
        and (not p_mocktails_only
             or r.id in (select ms.id from public.mocktail_safe_recipes ms))
      order by cr.position, cr.recipe_id
      limit 1
    ) as cover_image_url,
    c.share_token,
    c.updated_at
  from public.collections c
  where c.user_id = (select auth.uid())
  order by c.updated_at desc, c.id;
$function$;

-- AC-1: the owner's list in the manual order. The page clamp is 1 to 200
-- (was 50) so Reorder mode loads the whole collection in one call (AC-3).
create or replace function public.fetch_collection_recipes(
  p_collection_id uuid,
  p_locale text default 'en'::text,
  p_page_limit integer default 20,
  p_page_offset integer default 0,
  p_mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    r.id,
    coalesce(rt.name, r.name) as name,
    r.image_url,
    r.alcoholic_status,
    r.name as base_name
  from public.collection_recipes cr
  join public.collections c on c.id = cr.collection_id
  join public.recipes r on r.id = cr.recipe_id
  left join public.recipe_translations rt
    on rt.recipe_id = r.id
    and rt.locale = (select locale from resolved_locale)
  where cr.collection_id = p_collection_id
    and c.user_id = (select auth.uid())
    -- Spec 0063: filtered before limit and offset.
    and (not p_mocktails_only
         or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  order by cr.position, r.id
  limit least(greatest(p_page_limit, 1), 200)
  offset greatest(p_page_offset, 0);
$function$;

-- AC-7: the shared og:image is the first stored drink in the manual order.
create or replace function public.fetch_shared_collection(p_token text)
returns table (
  name text,
  owner_display_name text,
  owned_collection_id uuid,
  cover_recipe_id uuid,
  cover_name text,
  cover_base_name text
)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    c.name,
    (select dn.display_name from public.get_display_names(array[c.user_id]) dn) as owner_display_name,
    case when c.user_id = (select auth.uid()) then c.id end as owned_collection_id,
    cover.id as cover_recipe_id,
    cover.name as cover_name,
    cover.name as cover_base_name
  from public.collections c
  left join lateral (
    select r.id, r.name
    from public.collection_recipes cr
    join public.recipes r on r.id = cr.recipe_id
    where cr.collection_id = c.id
      and r.deleted_at is null
    order by cr.position, cr.recipe_id
    limit 1
  ) cover on true
  where c.id = public.collection_id_for_token(p_token);
$function$;

-- AC-1: the shared page in the owner's order. Clamp stays 1 to 50.
create or replace function public.fetch_shared_collection_recipes(
  p_token text,
  p_locale text default 'en'::text,
  p_page_limit integer default 20,
  p_page_offset integer default 0,
  p_mocktails_only boolean default false
)
returns table (
  id uuid,
  name text,
  image_url text,
  alcoholic_status text,
  base_name text
)
language sql
stable
security definer
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    r.id,
    coalesce(rt.name, r.name) as name,
    r.image_url,
    r.alcoholic_status,
    r.name as base_name
  from public.collection_recipes cr
  join public.recipes r on r.id = cr.recipe_id
  left join public.recipe_translations rt
    on rt.recipe_id = r.id
    and rt.locale = (select locale from resolved_locale)
  where cr.collection_id = public.collection_id_for_token(p_token)
    and r.deleted_at is null
    and (not p_mocktails_only
         or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  order by cr.position, r.id
  limit least(greatest(p_page_limit, 1), 50)
  offset greatest(p_page_offset, 0);
$function$;

-- 5. Copy keeps the manual order (AC-9) ------------------------------------------------
--
-- Same as spec 0073 except the drinks get explicit positions 1..n in the
-- source's order (the microsecond added_at offsets are gone).
create or replace function public.copy_shared_collection(p_token text)
returns table (
  new_collection_id uuid,
  copied_count integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_source_id uuid;
  v_owner uuid;
  v_name text;
  v_candidate text;
  v_suffix text;
  v_n integer := 2;
  v_new_id uuid;
  v_count integer;
begin
  if v_uid is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  v_source_id := public.collection_id_for_token(p_token);
  if v_source_id is null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  select c.user_id, c.name into v_owner, v_name
  from public.collections c
  where c.id = v_source_id;

  if v_owner = v_uid then
    raise exception 'own_collection' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(hashtext('collections:' || v_uid::text));

  v_candidate := v_name;
  while exists (
    select 1 from public.collections c
    where c.user_id = v_uid and lower(c.name) = lower(v_candidate)
  ) loop
    v_suffix := ' (' || v_n || ')';
    v_candidate := rtrim(left(v_name, 60 - char_length(v_suffix))) || v_suffix;
    v_n := v_n + 1;
  end loop;

  insert into public.collections (user_id, name)
  values (v_uid, v_candidate)
  returning id into v_new_id;

  insert into public.collection_recipes (collection_id, recipe_id, position)
  select
    v_new_id,
    src.recipe_id,
    src.ord
  from (
    select
      cr.recipe_id,
      row_number() over (order by cr.position, cr.recipe_id)::integer as ord
    from public.collection_recipes cr
    join public.recipes r on r.id = cr.recipe_id
    where cr.collection_id = v_source_id
      and r.deleted_at is null
  ) src;

  get diagnostics v_count = row_count;

  return query select v_new_id, v_count;
end;
$$;

notify pgrst, 'reload schema';

commit;
