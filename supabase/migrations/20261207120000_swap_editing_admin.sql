-- Swap editing admin page (spec 0087 build plan task 1).
--
-- 1. ingredients.substitutes_source ('script' | 'admin' | null), backfilled
--    to 'script' wherever substitutes_reviewed_at is set, then a check that
--    the two columns are null together (AC-10).
-- 2. ingredient_substitutes_ingredient_rank_key recreated as deferrable
--    initially deferred, so one transaction can swap the ranks of kept rows.
--    Every on conflict on this table targets the primary key, never this key.
-- 3. admin_set_ingredient_substitutes: replaces one ingredient's whole swap
--    list in a locked transaction, updating kept rows in place so unchanged
--    notes keep their translations (AC-6, AC-9, AC-12).
-- 4. admin_clear_ingredient_substitutes_review: Mark as not reviewed (AC-7).
-- 5. admin_list_ingredient_substitutes: the Swaps list page (AC-2).
--
-- From here on only three paths write substitutes_reviewed_at and
-- substitutes_source: the apply script SQL, the admin save, and the admin
-- clear. Any reset by hand must clear both columns together.
-- Spec: docs/specs/0087-swap-editing-admin-page/index.md

begin;

-- 1. ingredients.substitutes_source ------------------------------------------------

alter table public.ingredients
  add column substitutes_source text;

update public.ingredients
set substitutes_source = 'script'
where substitutes_reviewed_at is not null;

alter table public.ingredients
  add constraint ingredients_substitutes_source_check
    check (substitutes_source in ('script', 'admin')),
  add constraint ingredients_substitutes_source_paired_check
    check ((substitutes_reviewed_at is null) = (substitutes_source is null));

comment on column public.ingredients.substitutes_source is
  'Who last reviewed this ingredient''s swaps: script (apply SQL) or admin (web admin save). Null exactly when substitutes_reviewed_at is null (spec 0087 AC-10).';

-- 2. Deferrable rank key ------------------------------------------------------------

alter table public.ingredient_substitutes
  drop constraint ingredient_substitutes_ingredient_rank_key;

alter table public.ingredient_substitutes
  add constraint ingredient_substitutes_ingredient_rank_key
    unique (ingredient_id, rank) deferrable initially deferred;

-- 3. admin_set_ingredient_substitutes ------------------------------------------------

create function public.admin_set_ingredient_substitutes(p_ingredient_id uuid, p_swaps jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_len int;
  v_i int;
  v_el jsonb;
  v_subs uuid[] := '{}';
  v_ranks int[] := '{}';
  v_ratios numeric[] := '{}';
  v_notes text[] := '{}';
  v_note text;
  v_category text;
  v_alcoholic boolean;
  v_bad uuid;
  v_bar int[];
  v_na int[];
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = (select auth.uid())
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_swaps is null or jsonb_typeof(p_swaps) <> 'array' then
    raise exception 'swaps must be a list' using errcode = '22023';
  end if;

  -- Parse every entry before touching anything.
  v_len := jsonb_array_length(p_swaps);
  for v_i in 0 .. v_len - 1 loop
    v_el := p_swaps -> v_i;
    -- Checked in steps, so no cast runs before its type check has passed.
    if jsonb_typeof(v_el) is distinct from 'object'
      or jsonb_typeof(v_el -> 'substitute_ingredient_id') is distinct from 'string'
      or jsonb_typeof(v_el -> 'rank') is distinct from 'number'
      or jsonb_typeof(v_el -> 'ratio') is distinct from 'number'
      or coalesce(jsonb_typeof(v_el -> 'note'), 'null') not in ('string', 'null')
    then
      raise exception 'malformed swap at index %', v_i using errcode = '22023';
    end if;
    if (v_el ->> 'substitute_ingredient_id')
         !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or (v_el ->> 'rank')::numeric <> trunc((v_el ->> 'rank')::numeric)
      or abs((v_el ->> 'rank')::numeric) > 1000
    then
      raise exception 'malformed swap at index %', v_i using errcode = '22023';
    end if;

    v_note := nullif(btrim(v_el ->> 'note'), '');
    v_subs := v_subs || (v_el ->> 'substitute_ingredient_id')::uuid;
    v_ranks := v_ranks || (v_el ->> 'rank')::numeric::int;
    v_ratios := v_ratios || round((v_el ->> 'ratio')::numeric, 2);
    v_notes := v_notes || v_note;
  end loop;

  -- Two saves (or a save and the apply SQL guard) on one ingredient run one
  -- after the other (AC-12).
  select i.category into v_category
  from public.ingredients i
  where i.id = p_ingredient_id
  for update;

  if not found then
    raise exception 'unknown ingredient' using errcode = '22023';
  end if;

  if v_len > 8 then
    raise exception 'too many swaps' using errcode = '22023';
  end if;

  select s.sub into v_bad
  from unnest(v_subs) with ordinality as s (sub, ord)
  where not exists (select 1 from public.ingredients i where i.id = s.sub)
  order by s.ord
  limit 1;
  if v_bad is not null then
    raise exception 'unknown substitute %', v_bad using errcode = '22023';
  end if;

  if p_ingredient_id = any (v_subs) then
    raise exception 'self swap' using errcode = '22023';
  end if;

  select s.sub into v_bad
  from unnest(v_subs) as s (sub)
  group by s.sub
  having count(*) > 1
  limit 1;
  if v_bad is not null then
    raise exception 'duplicate substitute %', v_bad using errcode = '22023';
  end if;

  for v_i in 1 .. v_len loop
    if v_ratios[v_i] < 0.25 or v_ratios[v_i] > 4 then
      raise exception 'ratio out of range at index %', v_i - 1 using errcode = '22023';
    end if;
  end loop;

  for v_i in 1 .. v_len loop
    if char_length(v_notes[v_i]) > 120 then
      raise exception 'note too long at index %', v_i - 1 using errcode = '22023';
    end if;
  end loop;

  -- Placement rule (AC-9), the database side of substituteRanks.
  v_alcoholic := public.is_alcoholic_category(v_category);

  select
    coalesce(array_agg(x.rank order by x.rank) filter (where public.is_alcoholic_category(i.category)), '{}'),
    coalesce(array_agg(x.rank order by x.rank) filter (where not public.is_alcoholic_category(i.category)), '{}')
  into v_bar, v_na
  from unnest(v_subs, v_ranks) as x (sub, rank)
  join public.ingredients i on i.id = x.sub;

  if not v_alcoholic and cardinality(v_bar) > 0 then
    raise exception 'alcoholic substitute for non alcoholic ingredient' using errcode = '22023';
  end if;

  if v_alcoholic then
    if cardinality(v_bar) > 5
      or cardinality(v_na) > 3
      or v_bar <> coalesce(array(select generate_series(1, cardinality(v_bar))), '{}')
      or v_na <> coalesce(array(select generate_series(6, 5 + cardinality(v_na))), '{}')
    then
      raise exception 'ranks break placement rule' using errcode = '22023';
    end if;
  elsif cardinality(v_na) > 5
    or v_na <> coalesce(array(select generate_series(1, cardinality(v_na))), '{}')
  then
    raise exception 'ranks break placement rule' using errcode = '22023';
  end if;

  -- Write: removed rows go (translations cascade), kept rows update in place
  -- only where something changed, new rows are inserted. The rank key is
  -- deferred, so kept rows can trade ranks.
  delete from public.ingredient_substitutes s
  where s.ingredient_id = p_ingredient_id
    and s.substitute_ingredient_id <> all (v_subs);

  update public.ingredient_substitutes s
  set rank = x.rank,
      ratio = x.ratio,
      note = x.note
  from unnest(v_subs, v_ranks, v_ratios, v_notes) as x (sub, rank, ratio, note)
  where s.ingredient_id = p_ingredient_id
    and s.substitute_ingredient_id = x.sub
    and (s.rank, s.ratio, s.note) is distinct from (x.rank::smallint, x.ratio, x.note);

  insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank, ratio, note)
  select p_ingredient_id, x.sub, x.rank, x.ratio, x.note
  from unnest(v_subs, v_ranks, v_ratios, v_notes) as x (sub, rank, ratio, note)
  where not exists (
    select 1 from public.ingredient_substitutes s
    where s.ingredient_id = p_ingredient_id
      and s.substitute_ingredient_id = x.sub
  );

  update public.ingredients i
  set substitutes_reviewed_at = now(),
      substitutes_source = 'admin'
  where i.id = p_ingredient_id;
end;
$$;

comment on function public.admin_set_ingredient_substitutes(uuid, jsonb) is
  'Web admin save: replaces one ingredient''s whole swap list, all or nothing, and marks it reviewed by admin (spec 0087 AC-6, AC-9).';

revoke all on function public.admin_set_ingredient_substitutes(uuid, jsonb) from public, anon;
grant execute on function public.admin_set_ingredient_substitutes(uuid, jsonb) to authenticated;

-- 4. admin_clear_ingredient_substitutes_review -----------------------------------------

create function public.admin_clear_ingredient_substitutes_review(p_ingredient_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = (select auth.uid())
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  perform 1
  from public.ingredients i
  where i.id = p_ingredient_id
  for update;

  if not found then
    raise exception 'unknown ingredient' using errcode = '22023';
  end if;

  -- Swap rows stay, so the apps keep showing them (AC-7).
  update public.ingredients i
  set substitutes_reviewed_at = null,
      substitutes_source = null
  where i.id = p_ingredient_id
    and i.substitutes_reviewed_at is not null;
end;
$$;

comment on function public.admin_clear_ingredient_substitutes_review(uuid) is
  'Web admin Mark as not reviewed: clears substitutes_reviewed_at and substitutes_source, keeps the swap rows (spec 0087 AC-7).';

revoke all on function public.admin_clear_ingredient_substitutes_review(uuid) from public, anon;
grant execute on function public.admin_clear_ingredient_substitutes_review(uuid) to authenticated;

-- 5. admin_list_ingredient_substitutes ------------------------------------------------

create function public.admin_list_ingredient_substitutes(
  p_query text default null,
  p_not_reviewed boolean default false,
  p_used_live boolean default false,
  p_translations_pending boolean default false,
  p_missing_na boolean default false,
  p_doesnt_fit boolean default false,
  p_page integer default 0
)
returns table (
  id uuid,
  name text,
  category text,
  bar_count integer,
  na_count integer,
  reviewed_at timestamptz,
  source text,
  translations_pending boolean,
  doesnt_fit boolean,
  total_count bigint
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_query text := nullif(btrim(p_query), '');
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = (select auth.uid())
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_page < 0 then
    raise exception 'page must not be negative' using errcode = '22023';
  end if;

  return query
  select
    i.id,
    i.name,
    i.category,
    c.bar_count,
    c.na_count,
    i.substitutes_reviewed_at,
    i.substitutes_source,
    tp.pending,
    df.doesnt_fit,
    count(*) over ()
  from public.ingredients i
  cross join lateral (
    select
      (count(*) filter (where s.rank <= 5))::int as bar_count,
      (count(*) filter (where s.rank >= 6))::int as na_count
    from public.ingredient_substitutes s
    where s.ingredient_id = i.id
  ) c
  cross join lateral (
    select exists (
      select 1
      from public.ingredient_substitutes s
      cross join public.supported_locales l
      where s.ingredient_id = i.id
        and s.note is not null
        and l.code <> 'en'
        and not exists (
          select 1
          from public.ingredient_substitute_translations t
          where t.ingredient_id = s.ingredient_id
            and t.substitute_ingredient_id = s.substitute_ingredient_id
            and t.locale = l.code
            and t.source_note_hash = s.note_hash
        )
    ) as pending
  ) tp
  cross join lateral (
    select exists (
      select 1
      from public.ingredient_substitutes s
      join public.ingredients si on si.id = s.substitute_ingredient_id
      where s.ingredient_id = i.id
        and case
          when public.is_alcoholic_category(i.category) then
            (public.is_alcoholic_category(si.category) and s.rank >= 6)
            or (not public.is_alcoholic_category(si.category) and s.rank <= 5)
          else public.is_alcoholic_category(si.category)
        end
    ) as doesnt_fit
  ) df
  where (v_query is null or strpos(lower(i.name), lower(v_query)) > 0)
    and (not coalesce(p_not_reviewed, false) or i.substitutes_reviewed_at is null)
    and (not coalesce(p_used_live, false) or exists (
      select 1
      from public.recipe_ingredients ri
      join public.recipes r on r.id = ri.recipe_id
      where ri.ingredient_id = i.id
        and r.deleted_at is null
    ))
    and (not coalesce(p_translations_pending, false) or tp.pending)
    and (not coalesce(p_missing_na, false)
      or (public.is_alcoholic_category(i.category) and c.na_count = 0))
    and (not coalesce(p_doesnt_fit, false) or df.doesnt_fit)
  order by lower(i.name), i.id
  limit 50
  offset coalesce(p_page, 0) * 50;
end;
$$;

comment on function public.admin_list_ingredient_substitutes(text, boolean, boolean, boolean, boolean, boolean, integer) is
  'Web admin Swaps list: 50 ingredients per page with swap counts, review state, and the five filters (spec 0087 AC-2).';

revoke all on function public.admin_list_ingredient_substitutes(text, boolean, boolean, boolean, boolean, boolean, integer) from public, anon;
grant execute on function public.admin_list_ingredient_substitutes(text, boolean, boolean, boolean, boolean, boolean, integer) to authenticated;

commit;
