-- Spec 0085 (food pairing suggestions), build plan task 1: the thin thread.
--
-- 1. Three tables: a shared, reviewed food list, its names in the 8 non
--    English locales, and each recipe's ranked picks (AC-10). Anyone can
--    read; no client writes directly.
-- 2. recipes.pairings_reviewed_at: null until a reviewed write has run.
-- 3. apply_recipe_pairings (service role, the reviewed script) and
--    admin_set_recipe_pairings (the web admin form): the only write paths.
--    Both keep a recipe at 0, 2, or 3 pairings numbered 1 to n (AC-10).
-- 4. fetch_recipe_detail gains food_pairings (AC-1, AC-2).
-- 5. Three tracer foods with all 8 translations. The reviewed seed in build
--    task 3 replaces them.
--
-- Rollback: supabase/rollbacks/20261206130000_food_pairings_down.sql.
-- Spec: docs/specs/0085-food-pairing-suggestions/index.md

-- 1. Tables ------------------------------------------------------------------------------------

create table public.pairing_foods (
  id text primary key,
  name text not null,
  food_group text not null,
  sort_order smallint not null,
  created_at timestamptz not null default now(),
  constraint pairing_foods_id_format check (id ~ '^[a-z][a-z0-9_]{1,40}$'),
  constraint pairing_foods_name_check check (
    name = btrim(name) and char_length(name) between 1 and 60
  ),
  -- FOOD_GROUPS in packages/shared/src/foodPairings.ts.
  constraint pairing_foods_food_group_check check (
    food_group in ('snack', 'cheese', 'seafood', 'meat', 'vegetarian', 'dessert')
  ),
  constraint pairing_foods_sort_order_check check (sort_order >= 1)
);

comment on table public.pairing_foods is
  'The shared, reviewed list of foods a recipe can pair with (spec 0085). English names. Seed migrations only.';
comment on column public.pairing_foods.sort_order is
  '1 based position within its food_group, from the review file order (spec 0085).';

create unique index pairing_foods_name_key on public.pairing_foods (lower(name));

create table public.pairing_food_translations (
  food_id text not null references public.pairing_foods (id) on delete cascade,
  locale text not null,
  name text not null,
  primary key (food_id, locale),
  constraint pairing_food_translations_locale_check check (
    locale in ('es', 'pt', 'fr', 'ru', 'hi', 'ja', 'ko', 'zh')
  ),
  constraint pairing_food_translations_name_check check (
    name = btrim(name) and char_length(name) between 1 and 60
  )
);

comment on table public.pairing_food_translations is
  'A pairing food''s name in one non English locale (spec 0085). Seed migrations only.';

create table public.recipe_food_pairings (
  recipe_id uuid not null references public.recipes (id) on delete cascade,
  position smallint not null,
  food_id text not null references public.pairing_foods (id) on delete restrict,
  primary key (recipe_id, position),
  constraint recipe_food_pairings_position_check check (position between 1 and 3),
  constraint recipe_food_pairings_recipe_food_key unique (recipe_id, food_id)
);

comment on table public.recipe_food_pairings is
  'A recipe''s ranked food pairings, 0, 2, or 3 per recipe (spec 0085). Written only by apply_recipe_pairings and admin_set_recipe_pairings.';

-- Backs the on delete restrict check and the --update "in use" query.
create index recipe_food_pairings_food_idx on public.recipe_food_pairings (food_id);

alter table public.pairing_foods enable row level security;
alter table public.pairing_food_translations enable row level security;
alter table public.recipe_food_pairings enable row level security;

create policy pairing_foods_select on public.pairing_foods
  for select to anon, authenticated using (true);
create policy pairing_food_translations_select on public.pairing_food_translations
  for select to anon, authenticated using (true);
create policy recipe_food_pairings_select on public.recipe_food_pairings
  for select to anon, authenticated using (true);

-- No insert, update, or delete policy: seed migrations and the two RPCs only.
revoke insert, update, delete, truncate on public.pairing_foods from anon, authenticated;
revoke insert, update, delete, truncate on public.pairing_food_translations from anon, authenticated;
revoke insert, update, delete, truncate on public.recipe_food_pairings from anon, authenticated;

-- 2. recipes.pairings_reviewed_at ----------------------------------------------------------------

alter table public.recipes add column pairings_reviewed_at timestamptz;

comment on column public.recipes.pairings_reviewed_at is
  'When a reviewed pairing write last ran for this recipe (spec 0085). Null = never reviewed; the default propose run picks it up.';

-- 3. Write RPCs --------------------------------------------------------------------------------

-- The reviewed script's bulk write (AC-8). Validates the whole payload first;
-- one bad row rejects everything (22023). For each listed recipe it replaces
-- the whole set in array order and stamps pairings_reviewed_at, including
-- recipes left with no foods.
create function public.apply_recipe_pairings(proposals jsonb)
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
create function public.admin_set_recipe_pairings(p_recipe_id uuid, p_food_ids text[])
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

-- 4. fetch_recipe_detail: food_pairings (AC-1, AC-2) ---------------------------------------------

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

-- 5. Tracer foods (replaced by the reviewed seed in build task 3) --------------------------------

insert into public.pairing_foods (id, name, food_group, sort_order) values
  ('salted_nuts', 'Salted nuts', 'snack', 1),
  ('aged_cheddar', 'Aged cheddar', 'cheese', 1),
  ('dark_chocolate', 'Dark chocolate', 'dessert', 1);

insert into public.pairing_food_translations (food_id, locale, name) values
  ('salted_nuts', 'es', 'Frutos secos salados'),
  ('salted_nuts', 'pt', 'Castanhas salgadas'),
  ('salted_nuts', 'fr', 'Noix salées'),
  ('salted_nuts', 'ru', 'Солёные орехи'),
  ('salted_nuts', 'hi', 'नमकीन मेवे'),
  ('salted_nuts', 'ja', '塩味のナッツ'),
  ('salted_nuts', 'ko', '짭짤한 견과류'),
  ('salted_nuts', 'zh', '咸味坚果'),
  ('aged_cheddar', 'es', 'Queso cheddar curado'),
  ('aged_cheddar', 'pt', 'Queijo cheddar curado'),
  ('aged_cheddar', 'fr', 'Cheddar affiné'),
  ('aged_cheddar', 'ru', 'Выдержанный чеддер'),
  ('aged_cheddar', 'hi', 'पुराना चेडर चीज़'),
  ('aged_cheddar', 'ja', '熟成チェダーチーズ'),
  ('aged_cheddar', 'ko', '숙성 체다 치즈'),
  ('aged_cheddar', 'zh', '陈年切达奶酪'),
  ('dark_chocolate', 'es', 'Chocolate negro'),
  ('dark_chocolate', 'pt', 'Chocolate amargo'),
  ('dark_chocolate', 'fr', 'Chocolat noir'),
  ('dark_chocolate', 'ru', 'Тёмный шоколад'),
  ('dark_chocolate', 'hi', 'डार्क चॉकलेट'),
  ('dark_chocolate', 'ja', 'ダークチョコレート'),
  ('dark_chocolate', 'ko', '다크 초콜릿'),
  ('dark_chocolate', 'zh', '黑巧克力');
