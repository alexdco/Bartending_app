-- Undo 20261230120000_collection_manual_order.sql (spec 0112): drop the
-- move function, the position trigger, the constraint, and the column, and
-- restore the five functions exactly as 20261130140000_named_collections.sql
-- left them (newest added first). Any manual order is lost.

begin;

drop function if exists public.move_collection_recipe(uuid, uuid, uuid);
drop trigger if exists collection_recipes_set_position on public.collection_recipes;
drop function if exists public.collection_recipes_set_position();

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
      order by cr.added_at desc, cr.recipe_id
      limit 1
    ) as cover_image_url,
    c.share_token,
    c.updated_at
  from public.collections c
  where c.user_id = (select auth.uid())
  order by c.updated_at desc, c.id;
$function$;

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
  order by cr.added_at desc, r.id
  limit least(greatest(p_page_limit, 1), 50)
  offset greatest(p_page_offset, 0);
$function$;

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
    order by cr.added_at desc, cr.recipe_id
    limit 1
  ) cover on true
  where c.id = public.collection_id_for_token(p_token);
$function$;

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
  order by cr.added_at desc, r.id
  limit least(greatest(p_page_limit, 1), 50)
  offset greatest(p_page_offset, 0);
$function$;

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

  insert into public.collection_recipes (collection_id, recipe_id, added_at)
  select
    v_new_id,
    src.recipe_id,
    now() - (src.ord * interval '1 microsecond')
  from (
    select cr.recipe_id, row_number() over (order by cr.added_at desc, cr.recipe_id) as ord
    from public.collection_recipes cr
    join public.recipes r on r.id = cr.recipe_id
    where cr.collection_id = v_source_id
      and r.deleted_at is null
  ) src;

  get diagnostics v_count = row_count;

  return query select v_new_id, v_count;
end;
$$;

alter table public.collection_recipes drop constraint collection_recipes_position_key;
alter table public.collection_recipes drop column position;

create index collection_recipes_collection_id_added_at_idx
  on public.collection_recipes (collection_id, added_at desc);

notify pgrst, 'reload schema';

commit;
