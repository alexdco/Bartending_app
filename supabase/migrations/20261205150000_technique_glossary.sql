-- Spec 0084 (technique glossary links), build plan task 1: the thin thread.
--
-- 1. Three seed only glossary tables: terms, per locale name and definition,
--    and per locale surface forms (AC-12). Anyone can read; no client can
--    write. Content arrives only through reviewed seed migrations.
-- 2. fetch_glossary(p_locale): only the terms linkable in that locale (AC-5),
--    with the Read more article only while it is published (AC-6).
-- 3. fetch_recipe_detail gains instructions_locale (AC-4).
-- 4. A one term tracer seed (dry-shake, English only). The reviewed seed in
--    build task 4 replaces it.
--
-- Rollback: supabase/rollbacks/20261205150000_technique_glossary_down.sql.
-- Spec: docs/specs/0084-technique-glossary-links/index.md

-- 1. Tables ------------------------------------------------------------------------------------

create table public.glossary_terms (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  link_in_text boolean not null default true,
  learn_article_id uuid null references public.learn_articles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint glossary_terms_slug_key unique (slug),
  constraint glossary_terms_slug_format check (
    slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 1 and 60
  )
);

comment on table public.glossary_terms is
  'Bar technique terms linked in recipe instructions and Learn articles (spec 0084). Seed only.';
  comment on column public.glossary_terms.link_in_text is
  'When false the term exists but is never linked in recipe or Learn text (spec 0084 AC-5).';

create index glossary_terms_learn_article_idx
  on public.glossary_terms (learn_article_id)
  where learn_article_id is not null;

create trigger glossary_terms_set_updated_at
  before update on public.glossary_terms
  for each row execute function public.set_updated_at();

create table public.glossary_term_translations (
  term_id uuid not null references public.glossary_terms (id) on delete cascade,
  locale text not null references public.supported_locales (code),
  name text not null,
  definition text not null,
  primary key (term_id, locale),
  constraint glossary_term_translations_name_length
    check (char_length(btrim(name)) between 1 and 60),
  constraint glossary_term_translations_definition_length
    check (char_length(btrim(definition)) between 1 and 280)
);

comment on table public.glossary_term_translations is
  'A glossary term''s name and alcohol neutral definition in one locale (spec 0084). Seed only.';

create table public.glossary_term_forms (
  id bigint generated always as identity primary key,
  term_id uuid not null,
  locale text not null,
  form text not null,
  constraint glossary_term_forms_translation_fkey
    foreign key (term_id, locale)
    references public.glossary_term_translations (term_id, locale)
    on delete cascade,
  constraint glossary_term_forms_trimmed
    check (form = btrim(form) and char_length(form) between 1 and 40)
);

comment on table public.glossary_term_forms is
  'Every way a glossary term is written in one locale''s text, matched after foldGlossaryText (spec 0084 AC-3). Seed only.';

-- AC-12: no two forms in one locale share the same lowercased text, across
-- all terms (the database backstop to the folded check in the seed script).
create unique index glossary_term_forms_locale_form_key
  on public.glossary_term_forms (locale, lower(form));

-- The composite foreign key's referencing columns (cascade deletes).
create index glossary_term_forms_term_locale_idx
  on public.glossary_term_forms (term_id, locale);

alter table public.glossary_terms enable row level security;
alter table public.glossary_term_translations enable row level security;
alter table public.glossary_term_forms enable row level security;

create policy glossary_terms_select on public.glossary_terms
  for select to anon, authenticated using (true);
create policy glossary_term_translations_select on public.glossary_term_translations
  for select to anon, authenticated using (true);
create policy glossary_term_forms_select on public.glossary_term_forms
  for select to anon, authenticated using (true);

-- No insert, update, or delete policy: seed migrations only (AC-12).
revoke insert, update, delete, truncate on public.glossary_terms from anon, authenticated;
revoke insert, update, delete, truncate on public.glossary_term_translations from anon, authenticated;
revoke insert, update, delete, truncate on public.glossary_term_forms from anon, authenticated;

-- 2. fetch_glossary ----------------------------------------------------------------------------

create function public.fetch_glossary(p_locale text)
returns table (
  slug text,
  name text,
  definition text,
  forms text[],
  learn_article jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  -- AC-5: only terms with link_in_text, a translation, and at least one form
  -- in p_locale. An unknown locale matches no translation: an empty set.
  select
    t.slug,
    tr.name,
    tr.definition,
    f.forms,
    -- AC-6: only while the article is published (the learn_articles read
    -- policy hides the rest from guests and members anyway).
    (
      select jsonb_build_object('id', a.id, 'title', a.title, 'category', a.category)
      from public.learn_articles a
      where a.id = t.learn_article_id
        and a.status = 'published'
    ) as learn_article
  from public.glossary_terms t
  join public.glossary_term_translations tr
    on tr.term_id = t.id and tr.locale = p_locale
  join lateral (
    select array_agg(gf.form order by gf.form) as forms
    from public.glossary_term_forms gf
    where gf.term_id = t.id and gf.locale = p_locale
  ) f on f.forms is not null
  where t.link_in_text
  order by t.slug;
$$;

revoke all on function public.fetch_glossary(text) from public;
grant execute on function public.fetch_glossary(text) to anon, authenticated, service_role;

-- 3. fetch_recipe_detail: instructions_locale (AC-4) --------------------------------------------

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
  instructions_locale text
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
    end as instructions_locale
  from public.recipes r
  left join public.recipe_translations rt
    on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
  where r.id = p_id
    and r.deleted_at is null;
$$;

revoke all on function public.fetch_recipe_detail(uuid, text) from public;
grant execute on function public.fetch_recipe_detail(uuid, text) to anon, authenticated, service_role;

-- 4. Tracer seed (replaced by the reviewed seed in build task 4) ---------------------------------

with term as (
  insert into public.glossary_terms (slug, link_in_text, learn_article_id)
  values ('dry-shake', true, null)
  returning id
), tr as (
  insert into public.glossary_term_translations (term_id, locale, name, definition)
  select id, 'en', 'Dry shake',
    'Shaking a drink without ice first, so ingredients like egg white or aquafaba whip into a rich foam. Then add ice and shake again to chill it.'
  from term
  returning term_id, locale
)
insert into public.glossary_term_forms (term_id, locale, form)
select tr.term_id, tr.locale, v.form
from tr
cross join (values ('dry shake'), ('dry-shake'), ('dry shaking'), ('dry-shaking')) as v (form);
