-- Spec 0110 slice 1: community creator pages, the thin thread.
-- Spec: docs/specs/0110-community-creator-pages/index.md
--
-- 1. creator_pages: one row per person with a live community recipe, a
--    stable random public_id, and the owner's hidden switch. No client grants.
-- 2. new_creator_public_id and insert_creator_page (5 tries on a collision).
-- 3. The recipes_ensure_creator_page trigger, and the backfill for today's
--    authors (created_at = their oldest live community recipe).
-- 4. user_display_name_moderation.screened_at, set by the allow branch of
--    record_display_name_screening and by admin_approve_display_name.
-- 5. The private helpers creator_page_status, creator_page_visibility (the
--    only place the AC-3 rule lives) and comment_guest_visible.
-- 6. The public reads get_creator_page and fetch_creator_recipes.
-- 7. recipe_creator_public_id (definer, the credit link id for this viewer)
--    and fetch_recipe_detail recreated with creator_public_id.

begin;

-- 1. Id generation ------------------------------------------------------------

-- 10 characters from a 32 letter alphabet (no l, o, 0, 1). Each random byte
-- maps % 32, and 256 is a multiple of 32, so there is no modulo bias.
create function public.new_creator_public_id()
returns text
language sql
volatile
set search_path = ''
as $$
  select string_agg(
    substr('abcdefghijkmnpqrstuvwxyz23456789', (get_byte(x.b, g.i) % 32) + 1, 1),
    '' order by g.i
  )
  from (select extensions.gen_random_bytes(10) as b) as x
  cross join generate_series(0, 9) as g(i);
$$;

revoke all on function public.new_creator_public_id() from public, anon, authenticated;

-- 2. creator_pages --------------------------------------------------------------

create table public.creator_pages (
  user_id uuid primary key references auth.users (id) on delete cascade,
  public_id text not null default public.new_creator_public_id()
    constraint creator_pages_public_id_format check (public_id ~ '^[a-km-np-z2-9]{10}$'),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint creator_pages_public_id_key unique (public_id)
);

comment on table public.creator_pages is
  'Spec 0110: a contributor''s public page identity, 1:1 with users. Read and written only through security definer functions.';

alter table public.creator_pages enable row level security;
revoke all on public.creator_pages from anon, authenticated;

-- Inserts the row when it is missing, retrying a public_id collision up to 5
-- times. Never fails its caller: any error becomes a warning, and the row is
-- created on the person's next approval or restore (spec 0110, data model).
create function public.insert_creator_page(p_user_id uuid, p_created_at timestamptz default now())
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_attempt int := 0;
begin
  loop
    begin
      insert into public.creator_pages (user_id, created_at)
      values (p_user_id, coalesce(p_created_at, now()))
      on conflict (user_id) do nothing;
      return;
    exception
      when unique_violation then
        v_attempt := v_attempt + 1;
        if v_attempt >= 5 then
          raise warning 'insert_creator_page: no free public_id after 5 tries for %', p_user_id;
          return;
        end if;
      when others then
        raise warning 'insert_creator_page failed for %: %', p_user_id, sqlerrm;
        return;
    end;
  end loop;
end;
$$;

revoke all on function public.insert_creator_page(uuid, timestamptz) from public, anon, authenticated;

-- 3. Creation trigger and backfill ---------------------------------------------

create function public.recipes_ensure_creator_page()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.insert_creator_page(new.submitted_by);
  return null;
end;
$$;

revoke all on function public.recipes_ensure_creator_page() from public, anon, authenticated;

create trigger recipes_ensure_creator_page
  after insert or update of submitted_by, deleted_at on public.recipes
  for each row
  when (new.source = 'community' and new.submitted_by is not null and new.deleted_at is null)
  execute function public.recipes_ensure_creator_page();

-- Today's authors, with a truthful "Contributor since".
select public.insert_creator_page(a.submitted_by, a.first_at)
from (
  select r.submitted_by, min(r.created_at) as first_at
  from public.recipes r
  where r.source = 'community'
    and r.submitted_by is not null
    and r.deleted_at is null
  group by r.submitted_by
) as a;

-- 4. screened_at -----------------------------------------------------------------

alter table public.user_display_name_moderation
  add column screened_at timestamptz null;

comment on column public.user_display_name_moderation.screened_at is
  'Spec 0110 AC-9: set when screening allows a name or an admin approves one. Never cleared; a cleared name leaves display_name null instead.';

-- Unchanged from 20261129130000_display_name_screening.sql except that the
-- allow branch sets screened_at.
create or replace function public.record_display_name_screening(
  p_user_id uuid,
  p_submitted_at timestamptz,
  p_outcome text,
  p_note text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mod public.user_display_name_moderation%rowtype;
  v_approved text;
  v_is_backfill boolean;
begin
  if p_outcome is null or p_outcome not in ('allowed', 'flagged', 'failed', 'skipped') then
    raise exception using errcode = 'P0001', message = 'invalid_input';
  end if;

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = p_user_id
  for update;

  if not found
    or v_mod.status is distinct from 'pending'
    or v_mod.submitted_at is distinct from p_submitted_at
  then
    return null;
  end if;

  if p_outcome = 'allowed' then
    insert into public.user_preferences as up (user_id, display_name)
    values (p_user_id, v_mod.pending_display_name)
    on conflict (user_id) do update set display_name = excluded.display_name;

    update public.user_display_name_moderation m
    set pending_display_name = null, status = null, flag_note = null,
        submitted_at = null, claimed_at = null, screening_attempts = 0,
        screened_at = now()
    where m.user_id = p_user_id;

    return 'approved';
  end if;

  if p_outcome = 'flagged' then
    select up.display_name into v_approved
    from public.user_preferences up
    where up.user_id = p_user_id;

    -- Derived at record time: a backfill row's candidate is the approved name.
    v_is_backfill := v_approved is not null and v_approved = v_mod.pending_display_name;

    if v_is_backfill then
      update public.user_preferences up
      set display_name = null
      where up.user_id = p_user_id;
    end if;

    update public.user_display_name_moderation m
    set status = 'flagged',
        flag_note = left(nullif(btrim(coalesce(p_note, '')), ''), 300),
        claimed_at = null,
        -- Refund a counted rename (it was counted when changed_at was set
        -- with this candidate).
        changed_at = case
          when m.changed_at is not null and m.changed_at >= m.submitted_at - interval '1 second'
          then null
          else m.changed_at
        end,
        flagged_count = case
          when m.flag_window_started_at is null
            or m.flag_window_started_at <= now() - interval '24 hours'
          then 1
          else m.flagged_count + 1
        end,
        flag_window_started_at = case
          when m.flag_window_started_at is null
            or m.flag_window_started_at <= now() - interval '24 hours'
          then now()
          else m.flag_window_started_at
        end
    where m.user_id = p_user_id;

    return 'flagged';
  end if;

  update public.user_display_name_moderation m
  set screening_attempts = case
        when p_outcome = 'failed' then least(m.screening_attempts + 1, 32767)
        else m.screening_attempts
      end,
      claimed_at = null
  where m.user_id = p_user_id;

  return 'pending';
end;
$$;

-- Unchanged from 20261129140000_display_name_admin_review.sql except that it
-- sets screened_at.
create or replace function public.admin_approve_display_name(p_user_id uuid, p_submitted_at timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mod public.user_display_name_moderation%rowtype;
begin
  if not public.is_current_user_admin() then
    raise exception using errcode = 'P0001', message = 'forbidden';
  end if;

  select * into v_mod
  from public.user_display_name_moderation m
  where m.user_id = p_user_id
  for update;

  if not found
    or v_mod.status is null
    or v_mod.status not in ('pending', 'flagged')
    or v_mod.submitted_at is distinct from p_submitted_at
  then
    return 'stale';
  end if;

  insert into public.user_preferences as up (user_id, display_name)
  values (p_user_id, v_mod.pending_display_name)
  on conflict (user_id) do update set display_name = excluded.display_name;

  update public.user_display_name_moderation m
  set pending_display_name = null, status = null, flag_note = null,
      submitted_at = null, claimed_at = null, screening_attempts = 0,
      changed_at = now(), screened_at = now()
  where m.user_id = p_user_id;

  return 'approved';
end;
$$;

-- 5. Private helpers --------------------------------------------------------------

-- The creator's own state (spec 0110 "State"), first match wins. Null when
-- the person has no creator_pages row.
create function public.creator_page_status(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when up.submissions_blocked_at is not null then 'submissions_blocked'
    when up.display_name is null or m.screened_at is null then 'name_pending'
    when not exists (
      select 1
      from public.recipes r
      where r.source = 'community'
        and r.submitted_by = cp.user_id
        and r.deleted_at is null
    ) then 'no_live_recipe'
    when cp.hidden then 'hidden'
    else 'live'
  end
  from public.creator_pages cp
  left join public.user_preferences up on up.user_id = cp.user_id
  left join public.user_display_name_moderation m on m.user_id = cp.user_id
  where cp.user_id = p_user_id;
$$;

-- That state plus the viewer: 'owner' (any status), 'public' (live and not
-- blocked by the viewer), or 'none'. Every creator read path decides here.
create function public.creator_page_visibility(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not exists (select 1 from public.creator_pages cp where cp.user_id = p_user_id) then 'none'
    when p_user_id = (select auth.uid()) then 'owner'
    when public.creator_page_status(p_user_id) = 'live'
      and not exists (
        select 1
        from public.user_blocks ub
        where ub.blocker_id = (select auth.uid())
          and ub.blocked_id = p_user_id
      ) then 'public'
    else 'none'
  end;
$$;

-- A comment a guest can see (AC-13). No auth.uid() and no admin branch, so
-- the count is the same for every viewer. Keep in step with the guest branch
-- of comment_own_visible and photo_own_visible.
create function public.comment_guest_visible(p_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.comments c
    join public.recipes r on r.id = c.recipe_id
    where c.id = p_comment_id
      and c.moderation_status = 'approved'
      and r.deleted_at is null
      and (
        c.body is not null
        or exists (
          select 1
          from public.comment_photos cp
          where cp.comment_id = c.id
            and cp.moderation_status = 'approved'
        )
      )
  );
$$;

revoke all on function public.creator_page_status(uuid) from public, anon, authenticated;
revoke all on function public.creator_page_visibility(uuid) from public, anon, authenticated;
revoke all on function public.comment_guest_visible(uuid) from public, anon, authenticated;

-- 6. Public reads ------------------------------------------------------------------

-- At most one row; zero rows is not found, alike for an unknown id, a page
-- that isn't live, and a viewer who blocked the creator (AC-3, AC-19).
create function public.get_creator_page(p_public_id text, p_mocktails_only boolean default false)
returns table (
  public_id text,
  display_name text,
  contributor_since timestamptz,
  recipe_count int,
  rating_average numeric,
  rating_count int,
  comment_count int,
  is_owner boolean,
  owner_status text
)
language sql
stable
security definer
set search_path = ''
as $$
  with shown as (
    select cp.user_id, cp.public_id, cp.created_at, v.visibility
    from public.creator_pages cp
    cross join lateral (select public.creator_page_visibility(cp.user_id) as visibility) as v
    where p_public_id ~ '^[a-km-np-z2-9]{10}$'
      and cp.public_id = p_public_id
      and v.visibility in ('owner', 'public')
  ),
  counted as (
    select r.id
    from public.recipes r
    join shown s on r.submitted_by = s.user_id
    where r.source = 'community'
      and r.deleted_at is null
      and (not coalesce(p_mocktails_only, false)
           or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  ),
  rating_stats as (
    select round(avg(ra.score)::numeric, 1) as average, count(*)::int as total
    from public.ratings ra
    where ra.recipe_id in (select c.id from counted c)
  ),
  comment_stats as (
    select count(*)::int as total
    from public.comments co
    where co.recipe_id in (select c.id from counted c)
      and public.comment_guest_visible(co.id)
  )
  select
    s.public_id,
    -- Only a screened name is ever returned (invariant 2); null only for the
    -- owner with no approved name.
    case when m.screened_at is not null then up.display_name end as display_name,
    s.created_at as contributor_since,
    (select count(*)::int from counted) as recipe_count,
    case when rs.total >= 3 then rs.average end as rating_average,
    rs.total as rating_count,
    cs.total as comment_count,
    s.visibility = 'owner' as is_owner,
    case when s.visibility = 'owner' then public.creator_page_status(s.user_id) end as owner_status
  from shown s
  left join public.user_preferences up on up.user_id = s.user_id
  left join public.user_display_name_moderation m on m.user_id = s.user_id
  cross join rating_stats rs
  cross join comment_stats cs;
$$;

-- The creator's counted recipes, newest first, with each one's own rating.
create function public.fetch_creator_recipes(
  p_public_id text,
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
  base_name text,
  rating_average numeric,
  rating_count int,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  ),
  shown as (
    select cp.user_id
    from public.creator_pages cp
    where p_public_id ~ '^[a-km-np-z2-9]{10}$'
      and cp.public_id = p_public_id
      and public.creator_page_visibility(cp.user_id) in ('owner', 'public')
  )
  select
    r.id,
    coalesce(rt.name, r.name) as name,
    r.image_url,
    r.alcoholic_status,
    r.name as base_name,
    rs.average as rating_average,
    rs.total as rating_count,
    r.created_at
  from public.recipes r
  join shown s on r.submitted_by = s.user_id
  left join public.recipe_translations rt
    on rt.recipe_id = r.id
    and rt.locale = (select locale from resolved_locale)
  cross join lateral (
    select round(avg(ra.score)::numeric, 1) as average, count(*)::int as total
    from public.ratings ra
    where ra.recipe_id = r.id
  ) as rs
  where r.source = 'community'
    and r.deleted_at is null
    and (not coalesce(p_mocktails_only, false)
         or r.id in (select ms.id from public.mocktail_safe_recipes ms))
  order by r.created_at desc, r.id desc
  limit least(greatest(coalesce(p_page_limit, 1), 1), 50)
  offset least(greatest(coalesce(p_page_offset, 0), 0), 10000);
$$;

revoke all on function public.get_creator_page(text, boolean) from public;
grant execute on function public.get_creator_page(text, boolean) to anon, authenticated;
revoke all on function public.fetch_creator_recipes(text, text, integer, integer, boolean) from public;
grant execute on function public.fetch_creator_recipes(text, text, integer, integer, boolean)
  to anon, authenticated;

-- 7. The credit link ---------------------------------------------------------------

-- The author's public_id when their page is shown to this viewer, else null.
-- fetch_recipe_detail runs as invoker and clients can't read creator_pages,
-- so the lookup is this definer helper. It returns no user id and nothing a
-- viewer couldn't already see by opening the page.
create function public.recipe_creator_public_id(p_recipe_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select cp.public_id
  from public.recipes r
  join public.creator_pages cp on cp.user_id = r.submitted_by
  where r.id = p_recipe_id
    and r.source = 'community'
    and r.deleted_at is null
    and public.creator_page_visibility(r.submitted_by) in ('owner', 'public');
$$;

revoke all on function public.recipe_creator_public_id(uuid) from public;
grant execute on function public.recipe_creator_public_id(uuid) to anon, authenticated, service_role;

-- Recreated from 20261216120000_strength_data_upkeep.sql (the latest
-- definition) with creator_public_id added last and nothing else changed.
drop function public.fetch_recipe_detail(uuid, text);

create function public.fetch_recipe_detail(p_id uuid, p_locale text default 'en'::text)
returns table (
  id uuid,
  name text,
  instructions text,
  image_url text,
  alcoholic_status text,
  glass text,
  difficulty text,
  method text,
  straining text,
  taste_tags text[],
  is_favorited boolean,
  ingredients jsonb,
  is_cocktaildb_recipe boolean,
  drink_style text,
  drink_style_note text,
  bartender_tip text,
  presentation_tip text,
  base_name text,
  mocktail_safe boolean,
  submitted_by_name text,
  is_community boolean,
  based_on jsonb,
  instructions_locale text,
  food_pairings jsonb,
  creator_public_id text
)
language sql
stable
set search_path = ''
as $$
  with resolved_locale as (
    select public.resolve_locale(p_locale) as locale
  )
  select
    r.id,
    coalesce(rt.name, r.name) as name,
    coalesce(rt.instructions, r.instructions) as instructions,
    r.image_url,
    r.alcoholic_status,
    coalesce(rt.glass, r.glass) as glass,
    r.difficulty,
    r.method,
    r.straining,
    coalesce(
      (
        select array_agg(coalesce(tt.name, t.name) order by t.normalized_name)
        from public.recipe_tags rtags
        join public.tags t on t.id = rtags.tag_id and t.kind = 'taste'
        left join public.tag_translations tt
          on tt.tag_id = t.id and tt.locale = (select locale from resolved_locale)
        where rtags.recipe_id = r.id
      ),
      array[]::text[]
    ) as taste_tags,
    exists (
      select 1 from public.favorites f
      where f.recipe_id = r.id and f.user_id = auth.uid()
    ) as is_favorited,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'ingredient_id', ri.ingredient_id,
            'name', coalesce(it.name, i.name),
            'measure', coalesce(rit.measure, ri.measure),
            'sort_order', ri.sort_order,
            'amount_value', ri.amount_value,
            'amount_max_value', ri.amount_max_value,
            'amount_unit', ri.amount_unit,
            'category', i.category,
            'is_staple', i.is_staple,
            'allergens', i.allergens,
            -- Spec 0078 AC-9: both returned as stored; the estimator reads
            -- abv only on alcoholic lines and volume_role only on the rest.
            'abv', i.abv,
            'volume_role', i.volume_role,
            -- Spec 0096 AC-4: a reviewed "no fixed amount" mark on the line.
            'no_measure_reviewed', ri.no_measure_reviewed_at is not null,
            -- Spec 0076 AC-14: only alcoholic lines (null category included)
            -- carry a review flag and non alcoholic swaps.
            'swaps_reviewed',
              public.is_alcoholic_category(i.category) and i.substitutes_reviewed_at is not null,
            'na_swaps',
              case
                when public.is_alcoholic_category(i.category) then coalesce(
                  (
                    select jsonb_agg(top.swap order by top.rank)
                    from (
                      select
                        s.rank,
                        jsonb_build_object(
                          'substitute_ingredient_id', s.substitute_ingredient_id,
                          'name', coalesce(sit.name, si.name),
                          'ratio', s.ratio,
                          'note', coalesce(st.note, s.note),
                          'category', si.category,
                          'allergens', si.allergens
                        ) as swap
                      from public.ingredient_substitutes s
                      join public.ingredients si on si.id = s.substitute_ingredient_id
                      left join public.ingredient_translations sit
                        on sit.ingredient_id = si.id
                        and sit.locale = (select locale from resolved_locale)
                      left join public.ingredient_substitute_translations st
                        on st.ingredient_id = s.ingredient_id
                        and st.substitute_ingredient_id = s.substitute_ingredient_id
                        and st.locale = (select locale from resolved_locale)
                        and st.source_note_hash = s.note_hash
                      where s.ingredient_id = i.id
                        and not public.is_alcoholic_category(si.category)
                      order by s.rank
                      limit 3
                    ) as top
                  ),
                  '[]'::jsonb
                )
                else '[]'::jsonb
              end
          )
          order by ri.sort_order
        )
        from public.recipe_ingredients ri
        join public.ingredients i on i.id = ri.ingredient_id
        left join public.ingredient_translations it
          on it.ingredient_id = i.id and it.locale = (select locale from resolved_locale)
        left join public.recipe_ingredient_translations rit
          on rit.recipe_id = ri.recipe_id
          and rit.ingredient_id = ri.ingredient_id
          and rit.locale = (select locale from resolved_locale)
        where ri.recipe_id = r.id
      ),
      '[]'::jsonb
    ) as ingredients,
    (r.source = 'catalog' and r.source_id !~ '^custom:') as is_cocktaildb_recipe,
    r.drink_style,
    coalesce(rt.drink_style_note, r.drink_style_note) as drink_style_note,
    coalesce(rt.bartender_tip, r.bartender_tip) as bartender_tip,
    coalesce(rt.presentation_tip, r.presentation_tip) as presentation_tip,
    r.name as base_name,
    -- Spec 0063 AC-6: the one definition of mocktail safe, from the view.
    r.id in (select ms.id from public.mocktail_safe_recipes ms) as mocktail_safe,
    -- Spec 0064 AC-16: read live, null once the account is deleted.
    case when r.source = 'community' then public.recipe_submitted_by_name(r.id) end as submitted_by_name,
    r.source = 'community' as is_community,
    -- Spec 0083 AC-17: the riff credit, only while the original is visible to
    -- the reader (security invoker, so the recipes policy decides).
    (
      select jsonb_build_object('id', b.id, 'name', coalesce(bt.name, b.name), 'base_name', b.name)
      from public.recipes b
      left join public.recipe_translations bt
        on bt.recipe_id = b.id and bt.locale = (select locale from resolved_locale)
      where b.id = r.based_on_recipe_id
        and b.deleted_at is null
    ) as based_on,
    -- Spec 0084 AC-4: the language the instructions text is written in, so
    -- glossary terms are matched and explained in that language.
    case
      when (select locale from resolved_locale) <> 'en'
        and nullif(btrim(rt.instructions), '') is not null
        then (select locale from resolved_locale)
      else 'en'
    end as instructions_locale,
    -- Spec 0085 AC-1, AC-2: ranked foods in the page locale, English name
    -- when the locale has no translation row; [] when the recipe has none.
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'id', p.food_id,
            'name', coalesce(t.name, f.name),
            'position', p.position
          )
          order by p.position
        )
        from public.recipe_food_pairings p
        join public.pairing_foods f on f.id = p.food_id
        left join public.pairing_food_translations t
          on t.food_id = f.id and t.locale = (select locale from resolved_locale)
        where p.recipe_id = r.id
      ),
      '[]'::jsonb
    ) as food_pairings,
    -- Spec 0110 AC-4, AC-11: the creator page id only while that page is
    -- shown to this viewer (owner or public), decided by
    -- creator_page_visibility through the definer helper.
    case when r.source = 'community' then public.recipe_creator_public_id(r.id) end as creator_public_id
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

revoke all on function public.fetch_recipe_detail(uuid, text) from public;
grant execute on function public.fetch_recipe_detail(uuid, text) to anon, authenticated, service_role;

commit;
