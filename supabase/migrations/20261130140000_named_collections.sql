-- Spec 0073 (named collections), build plan task 1
-- (AC-1, AC-2, AC-3, AC-5, AC-7 to AC-13).
--
-- 1. collections: one row per named list, owner scoped like party_plans,
--    with name rules, a unique name per user ignoring case, a 50 per user
--    limit trigger, updated_at, and a revocable share token.
-- 2. collection_recipes: drinks in a collection, keyed (collection_id,
--    recipe_id), with a 200 drinks limit trigger and a trigger that bumps
--    the parent's updated_at.
-- 3. Column grants: clients never write user_id, share_token, or shared_at.
-- 4. Owner reads: fetch_collections, fetch_favorites_summary,
--    fetch_collection_recipes (security invoker, RLS scoped).
-- 5. Sharing: set_collection_sharing mints, clears, or resets the token.
-- 6. Shared reads and copy: collection_id_for_token (internal),
--    fetch_shared_collection, fetch_shared_collection_recipes,
--    copy_shared_collection (security definer, exact token only).
--
-- Security definer functions skip RLS, so they repeat the recipes_select
-- rule (deleted_at is null) explicitly.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261130140000_named_collections_down.sql.
-- Checks: supabase/tests/named_collections_check.sql.
-- Spec: docs/specs/0073-named-collections/index.md

begin;

-- 1. collections --------------------------------------------------------------

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null,
  share_token text,
  shared_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint collections_name_check
    check (name = btrim(name) and char_length(name) between 1 and 60),
  constraint collections_share_token_check
    check (share_token ~ '^[A-Za-z0-9_-]{22}$'),
  constraint collections_share_pair_check
    check ((share_token is null) = (shared_at is null))
);

-- AC-2, AC-11: names are unique per user, ignoring case.
create unique index collections_user_id_lower_name_key
  on public.collections (user_id, lower(name));

create unique index collections_share_token_key
  on public.collections (share_token)
  where share_token is not null;

-- The Saved list reads one user's collections, most recently updated first.
create index collections_user_id_updated_at_idx
  on public.collections (user_id, updated_at desc);

alter table public.collections enable row level security;

create policy collections_select on public.collections
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy collections_insert on public.collections
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy collections_update on public.collections
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy collections_delete on public.collections
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

create trigger collections_set_updated_at
  before update on public.collections
  for each row
  execute function public.set_updated_at();

-- AC-11: at most 50 collections per user. The advisory lock serializes
-- concurrent inserts for one user (copy_shared_collection takes the same
-- lock before choosing a name). security definer so the count sees every
-- row of that user whatever the caller's RLS.
create function public.collections_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('collections:' || new.user_id::text));
  if (select count(*) from public.collections c where c.user_id = new.user_id) >= 50 then
    raise exception 'collection_limit' using errcode = 'P0001',
      detail = 'A user can have at most 50 collections.';
  end if;
  return new;
end;
$$;

revoke all on function public.collections_enforce_limit() from public, anon, authenticated;

create trigger collections_enforce_limit
  before insert on public.collections
  for each row
  execute function public.collections_enforce_limit();

-- 2. collection_recipes ---------------------------------------------------------

create table public.collection_recipes (
  collection_id uuid not null references public.collections (id) on delete cascade,
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  added_at timestamptz not null default now(),
  primary key (collection_id, recipe_id)
);

-- The recipe cascade and the chooser's tick lookup.
create index collection_recipes_recipe_id_idx
  on public.collection_recipes (recipe_id);

-- Paging a collection newest added first.
create index collection_recipes_collection_id_added_at_idx
  on public.collection_recipes (collection_id, added_at desc);

alter table public.collection_recipes enable row level security;

create policy collection_recipes_select on public.collection_recipes
  for select
  to authenticated
  using (exists (
    select 1 from public.collections c
    where c.id = collection_id and c.user_id = (select auth.uid())
  ));

create policy collection_recipes_insert on public.collection_recipes
  for insert
  to authenticated
  with check (exists (
    select 1 from public.collections c
    where c.id = collection_id and c.user_id = (select auth.uid())
  ));

create policy collection_recipes_delete on public.collection_recipes
  for delete
  to authenticated
  using (exists (
    select 1 from public.collections c
    where c.id = collection_id and c.user_id = (select auth.uid())
  ));

-- AC-11: at most 200 drinks per collection. Locking the parent row
-- serializes concurrent inserts into one collection. A drink already in the
-- collection passes, so "on conflict do nothing" stays a no op on a full
-- collection (AC-4).
create function public.collection_recipes_enforce_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.collections c where c.id = new.collection_id for update;

  if exists (
    select 1 from public.collection_recipes cr
    where cr.collection_id = new.collection_id and cr.recipe_id = new.recipe_id
  ) then
    return new;
  end if;

  if (
    select count(*) from public.collection_recipes cr
    where cr.collection_id = new.collection_id
  ) >= 200 then
    raise exception 'collection_recipe_limit' using errcode = 'P0001',
      detail = 'A collection can hold at most 200 drinks.';
  end if;
  return new;
end;
$$;

revoke all on function public.collection_recipes_enforce_limit() from public, anon, authenticated;

create trigger collection_recipes_enforce_limit
  before insert on public.collection_recipes
  for each row
  execute function public.collection_recipes_enforce_limit();

-- Adding or removing a drink bumps the parent's updated_at, so the Saved
-- list orders by the last edit (AC-1). security definer because clients may
-- only update the name column. During a cascade delete the parent is
-- already gone and the update touches 0 rows, silently.
create function public.collection_recipes_touch_collection()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.collections
  set updated_at = now()
  where id = coalesce(new.collection_id, old.collection_id);
  return null;
end;
$$;

revoke all on function public.collection_recipes_touch_collection() from public, anon, authenticated;

create trigger collection_recipes_touch_collection
  after insert or delete on public.collection_recipes
  for each row
  execute function public.collection_recipes_touch_collection();

-- 3. Grants ------------------------------------------------------------------------
--
-- New public tables grant everything to anon and authenticated by default,
-- and a column grant does not narrow a table grant, so revoke first.

revoke all on public.collections, public.collection_recipes from anon, authenticated;

grant select, delete on public.collections to authenticated;
grant insert (name) on public.collections to authenticated;
grant update (name) on public.collections to authenticated;

grant select, delete on public.collection_recipes to authenticated;
grant insert (collection_id, recipe_id) on public.collection_recipes to authenticated;

-- 4. Owner reads ---------------------------------------------------------------------

-- AC-1, AC-6: the Saved list rows. Counts and covers use the mocktail filter.
create function public.fetch_collections(p_mocktails_only boolean default false)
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

revoke execute on function public.fetch_collections(boolean) from public;
grant execute on function public.fetch_collections(boolean) to anon, authenticated;

-- AC-1, AC-6: the pinned Favorites row. favorites is only read here.
create function public.fetch_favorites_summary(p_mocktails_only boolean default false)
returns table (
  visible_count integer,
  cover_image_url text
)
language sql
stable
security invoker
set search_path = ''
as $function$
  with visible as (
    select r.image_url, f.created_at, f.recipe_id
    from public.favorites f
    join public.recipes r on r.id = f.recipe_id
    where f.user_id = (select auth.uid())
      and (not p_mocktails_only
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  )
  select
    (select count(*)::integer from visible) as visible_count,
    (
      select v.image_url from visible v
      order by v.created_at desc, v.recipe_id
      limit 1
    ) as cover_image_url;
$function$;

revoke execute on function public.fetch_favorites_summary(boolean) from public;
grant execute on function public.fetch_favorites_summary(boolean) to anon, authenticated;

-- AC-5, AC-6: a collection's drinks, newest added first. Same columns and
-- page clamp as fetch_favorite_recipes. Empty for anyone but the owner.
create function public.fetch_collection_recipes(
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

revoke execute on function public.fetch_collection_recipes(uuid, text, integer, integer, boolean) from public;
grant execute on function public.fetch_collection_recipes(uuid, text, integer, integer, boolean)
  to anon, authenticated;

-- 5. Sharing -----------------------------------------------------------------------
--
-- AC-7, AC-13: only a signed in (non guest) owner. A missing is_anonymous
-- claim counts as a guest. enable is idempotent; disable clears both
-- columns; reset mints a new token so the old link dies at once.

create function public.set_collection_sharing(p_collection_id uuid, p_action text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_token text;
begin
  if v_uid is null or coalesce(auth.jwt() ->> 'is_anonymous', 'true') <> 'false' then
    raise exception 'sign_in_required' using errcode = 'P0001';
  end if;

  if p_action is null or p_action not in ('enable', 'disable', 'reset') then
    raise exception 'invalid_action' using errcode = 'P0001';
  end if;

  select c.share_token into v_token
  from public.collections c
  where c.id = p_collection_id and c.user_id = v_uid
  for update;

  if not found then
    raise exception 'not_found' using errcode = 'P0001';
  end if;

  if p_action = 'disable' then
    update public.collections
    set share_token = null, shared_at = null
    where id = p_collection_id;
    return null;
  end if;

  if p_action = 'enable' and v_token is not null then
    return v_token;
  end if;

  -- 128 random bits, base64url without padding: 22 characters.
  v_token := translate(rtrim(encode(extensions.gen_random_bytes(16), 'base64'), '='), '+/', '-_');

  update public.collections
  set share_token = v_token, shared_at = now()
  where id = p_collection_id;

  return v_token;
end;
$$;

revoke all on function public.set_collection_sharing(uuid, text) from public, anon;
grant execute on function public.set_collection_sharing(uuid, text) to authenticated;

-- 6. Shared reads and copy -------------------------------------------------------------

-- Internal: the collection id for a well formed, live token, else null.
-- Every token path uses it, so a malformed token, a reset token, and a
-- collection with sharing off all behave the same (AC-9).
create function public.collection_id_for_token(p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $function$
  select c.id
  from public.collections c
  where p_token ~ '^[A-Za-z0-9_-]{22}$'
    and c.share_token = p_token;
$function$;

revoke all on function public.collection_id_for_token(text) from public, anon, authenticated;

-- AC-8, AC-10, AC-13: name, the approved display name, the owner's own id
-- (only to the owner), and the newest stored visible drink for og:image.
-- No user id, email, or collection id reaches anyone else.
create function public.fetch_shared_collection(p_token text)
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

revoke all on function public.fetch_shared_collection(text) from public;
grant execute on function public.fetch_shared_collection(text) to anon, authenticated;

-- AC-6, AC-8: the shared collection's drinks, same shape as
-- fetch_collection_recipes. Empty when the token is not live.
create function public.fetch_shared_collection_recipes(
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

revoke all on function public.fetch_shared_collection_recipes(text, text, integer, integer, boolean) from public;
grant execute on function public.fetch_shared_collection_recipes(text, text, integer, integer, boolean)
  to anon, authenticated;

-- AC-10: copy every stored visible drink (ignoring the viewer's mocktails
-- mode) into a new collection of the caller's, named the same or
-- "{base} ({n})" with the lowest free n. The advisory lock is the one
-- collections_enforce_limit takes, so a concurrent create cannot take the
-- chosen name. Drinks keep the source order through added_at offsets.
create function public.copy_shared_collection(p_token text)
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

revoke all on function public.copy_shared_collection(text) from public, anon;
grant execute on function public.copy_shared_collection(text) to authenticated;

notify pgrst, 'reload schema';

commit;
