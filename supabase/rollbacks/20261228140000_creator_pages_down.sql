-- Rollback for 20261228140000_creator_pages.sql (spec 0110 slice 1).
-- Restores fetch_recipe_detail, record_display_name_screening, and
-- admin_approve_display_name exactly as their previous migrations defined
-- them, then drops every creator page object and screened_at.

begin;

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
  food_pairings jsonb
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
    ) as food_pairings
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

revoke all on function public.fetch_recipe_detail(uuid, text) from public;
grant execute on function public.fetch_recipe_detail(uuid, text) to anon, authenticated, service_role;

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
        submitted_at = null, claimed_at = null, screening_attempts = 0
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
      changed_at = now()
  where m.user_id = p_user_id;

  return 'approved';
end;
$$;

drop function public.recipe_creator_public_id(uuid);
drop function public.fetch_creator_recipes(text, text, integer, integer, boolean);
drop function public.get_creator_page(text, boolean);
drop function public.comment_guest_visible(uuid);
drop function public.creator_page_visibility(uuid);
drop function public.creator_page_status(uuid);

alter table public.user_display_name_moderation drop column screened_at;

drop trigger recipes_ensure_creator_page on public.recipes;
drop function public.recipes_ensure_creator_page();
drop function public.insert_creator_page(uuid, timestamptz);
drop table public.creator_pages;
drop function public.new_creator_public_id();

commit;
