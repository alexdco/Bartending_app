-- Glossary admin tab (spec 0088).
--
-- 1. glossary_term_translations.content_hash: a stored generated hash of the
--    trimmed name and definition (AC-7).
-- 2. glossary_term_translations.source_en_hash: the English content_hash a
--    non English row was written from. Backfilled from each term's current
--    English row, so every live translation starts Current, then a check
--    that it is null exactly for the English row (AC-7, AC-13).
-- 3. glossary_term_forms: a ja, ko, or zh form is at least 2 characters
--    (AC-13). The seed validator already enforced this, so live rows pass.
-- 4. admin_save_glossary_term: writes one whole term (term row, every
--    translation, every form) in one locked transaction (AC-6, AC-7, AC-11).
-- 5. admin_set_glossary_term_linked: the list's Hide and Show (AC-3).
-- 6. admin_delete_glossary_term: Delete term (AC-12).
--
-- The three tables stay readable by anyone and writable by no client: the
-- three admin RPCs above and migrations are the only writers.
--
-- Rollback: supabase/rollbacks/20261208120000_glossary_admin_down.sql.
-- Checks: supabase/tests/glossary_admin_check.sql.
-- Spec: docs/specs/0088-glossary-admin-tab/index.md

begin;

-- 1. content_hash ------------------------------------------------------------------

alter table public.glossary_term_translations
  add column content_hash text not null
    generated always as (md5(btrim(name) || E'\n' || btrim(definition))) stored;

comment on column public.glossary_term_translations.content_hash is
  'md5 of the trimmed name and definition. Non English rows compare their source_en_hash with the English row''s content_hash (spec 0088 AC-7).';

-- 2. source_en_hash ----------------------------------------------------------------

alter table public.glossary_term_translations
  add column source_en_hash text;

update public.glossary_term_translations t
set source_en_hash = en.content_hash
from public.glossary_term_translations en
where en.term_id = t.term_id
  and en.locale = 'en'
  and t.locale <> 'en';

-- Fails (and the whole migration with it) if any non English row has no
-- English row to backfill from; spec 0084's seed refused such terms.
alter table public.glossary_term_translations
  add constraint glossary_term_translations_source_en_hash_check
    check ((locale = 'en') = (source_en_hash is null));

comment on column public.glossary_term_translations.source_en_hash is
  'The English content_hash this translation was written from. Equal to the English row''s content_hash: Current; different: Needs update. Null exactly for the en row (spec 0088 AC-7).';

-- 3. ja, ko, zh forms are at least 2 characters --------------------------------------

alter table public.glossary_term_forms
  add constraint glossary_term_forms_cjk_length
    check (locale not in ('ja', 'ko', 'zh') or char_length(form) >= 2);

-- Comments: edited in the admin from now on -----------------------------------------

comment on table public.glossary_terms is
  'Bar technique terms linked in recipe instructions and Learn articles (spec 0084). Edited in the admin (spec 0088).';
comment on table public.glossary_term_translations is
  'A glossary term''s name and alcohol neutral definition in one locale (spec 0084). Edited in the admin (spec 0088).';
comment on table public.glossary_term_forms is
  'Every way a glossary term is written in one locale''s text, matched after foldGlossaryText (spec 0084 AC-3). Edited in the admin (spec 0088).';

-- 4. admin_save_glossary_term ----------------------------------------------------------

create function public.admin_save_glossary_term(
  p_term jsonb,
  -- Null to create a term.
  p_term_id uuid default null,
  -- Required with p_term_id: updated_at exactly as it was read.
  p_expected_updated_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_translations jsonb;
  v_el jsonb;
  v_form jsonb;
  v_i int;
  v_locale text;
  v_locales text[] := '{}';
  v_name text;
  v_definition text;
  v_slug text;
  v_link boolean;
  v_article uuid;
  v_current timestamptz;
  v_snapshot jsonb;
  v_old jsonb;
  v_term_id uuid;
  v_en_hash text;
  v_source text;
  v_updated_at timestamptz;
begin
  -- (1) Admin check.
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = (select auth.uid())
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  -- (2) On update, lock the term and compare updated_at (AC-11). A term
  -- deleted since it was opened has changed too.
  if p_term_id is not null then
    if p_expected_updated_at is null then
      raise exception 'malformed term' using errcode = '22023';
    end if;
    select t.updated_at into v_current
    from public.glossary_terms t
    where t.id = p_term_id
    for update;
    if not found or v_current <> p_expected_updated_at then
      raise exception 'term changed' using errcode = 'P0001';
    end if;
  end if;

  -- (3) Payload shape, checked in steps so no cast runs before its type check.
  if p_term is null
    or jsonb_typeof(p_term) <> 'object'
    or jsonb_typeof(p_term -> 'translations') is distinct from 'array'
    or jsonb_typeof(p_term -> 'link_in_text') is distinct from 'boolean'
    or coalesce(jsonb_typeof(p_term -> 'learn_article_id'), 'null') not in ('string', 'null')
  then
    raise exception 'malformed term' using errcode = '22023';
  end if;

  v_translations := p_term -> 'translations';
  v_link := (p_term ->> 'link_in_text')::boolean;

  for v_i in 0 .. jsonb_array_length(v_translations) - 1 loop
    v_el := v_translations -> v_i;
    if jsonb_typeof(v_el) is distinct from 'object'
      or jsonb_typeof(v_el -> 'locale') is distinct from 'string'
      or jsonb_typeof(v_el -> 'name') is distinct from 'string'
      or jsonb_typeof(v_el -> 'definition') is distinct from 'string'
      or jsonb_typeof(v_el -> 'forms') is distinct from 'array'
      or coalesce(jsonb_typeof(v_el -> 'mark_current'), 'boolean') <> 'boolean'
    then
      raise exception 'malformed term' using errcode = '22023';
    end if;
    for v_form in select f from jsonb_array_elements(v_el -> 'forms') as f loop
      if jsonb_typeof(v_form) <> 'string' then
        raise exception 'malformed term' using errcode = '22023';
      end if;
    end loop;

    v_locale := v_el ->> 'locale';
    if not exists (select 1 from public.supported_locales l where l.code = v_locale) then
      raise exception 'unknown locale %', v_locale using errcode = '22023';
    end if;
    if v_locale = any (v_locales) then
      raise exception 'duplicate locale %', v_locale using errcode = '22023';
    end if;
    v_locales := v_locales || v_locale;

    -- The table checks, named (AC-13).
    if char_length(btrim(v_el ->> 'name')) not between 1 and 60 then
      raise exception 'name length %', v_locale using errcode = '22023';
    end if;
    if char_length(btrim(v_el ->> 'definition')) not between 1 and 280 then
      raise exception 'definition length %', v_locale using errcode = '22023';
    end if;
    if exists (
      select 1
      from jsonb_array_elements_text(v_el -> 'forms') as f (form)
      where f.form <> btrim(f.form)
        or char_length(f.form) not between 1 and 40
        or (v_locale in ('ja', 'ko', 'zh') and char_length(f.form) < 2)
    ) then
      raise exception 'bad form %', v_locale using errcode = '22023';
    end if;
  end loop;

  if not ('en' = any (v_locales)) then
    raise exception 'missing en' using errcode = '22023';
  end if;

  if p_term_id is null then
    if jsonb_typeof(p_term -> 'slug') is distinct from 'string' then
      raise exception 'bad slug' using errcode = '22023';
    end if;
    v_slug := p_term ->> 'slug';
    if v_slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or char_length(v_slug) > 60 then
      raise exception 'bad slug' using errcode = '22023';
    end if;
  end if;

  if jsonb_typeof(p_term -> 'learn_article_id') = 'string' then
    if (p_term ->> 'learn_article_id')
      !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then
      raise exception 'unknown learn article' using errcode = '22023';
    end if;
    v_article := (p_term ->> 'learn_article_id')::uuid;
    if not exists (select 1 from public.learn_articles a where a.id = v_article) then
      raise exception 'unknown learn article' using errcode = '22023';
    end if;
  end if;

  -- (4) Snapshot the stored translations before anything is written.
  if p_term_id is not null then
    select coalesce(jsonb_object_agg(
      tr.locale,
      jsonb_build_object('name', tr.name, 'definition', tr.definition, 'source_en_hash', tr.source_en_hash)
    ), '{}'::jsonb)
    into v_snapshot
    from public.glossary_term_translations tr
    where tr.term_id = p_term_id;
  else
    v_snapshot := '{}'::jsonb;
  end if;

  -- (5) The term row. On update this always fires set_updated_at, even when
  -- only a translation changed, so updated_at is the stale check (AC-11).
  -- The slug is never written on update.
  if p_term_id is null then
    insert into public.glossary_terms (slug, link_in_text, learn_article_id)
    values (v_slug, v_link, v_article)
    returning id into v_term_id;
  else
    v_term_id := p_term_id;
    update public.glossary_terms t
    set link_in_text = v_link,
        learn_article_id = v_article
    where t.id = v_term_id;
  end if;

  -- (6) English first, for its new content_hash.
  select el into v_el
  from jsonb_array_elements(v_translations) as el
  where el ->> 'locale' = 'en';

  insert into public.glossary_term_translations (term_id, locale, name, definition, source_en_hash)
  values (v_term_id, 'en', btrim(v_el ->> 'name'), btrim(v_el ->> 'definition'), null)
  on conflict (term_id, locale) do update
    set name = excluded.name,
        definition = excluded.definition
  returning content_hash into v_en_hash;

  -- (7) Every other locale. The server decides "changed"; the client's
  -- mark_current says "drafted or ticked Still correct" (AC-7).
  for v_el in
    select el from jsonb_array_elements(v_translations) as el
    where el ->> 'locale' <> 'en'
  loop
    v_locale := v_el ->> 'locale';
    v_name := btrim(v_el ->> 'name');
    v_definition := btrim(v_el ->> 'definition');
    v_old := v_snapshot -> v_locale;
    if v_old is null
      or btrim(v_old ->> 'name') <> v_name
      or btrim(v_old ->> 'definition') <> v_definition
      or coalesce((v_el ->> 'mark_current')::boolean, false)
    then
      v_source := v_en_hash;
    else
      v_source := v_old ->> 'source_en_hash';
    end if;

    insert into public.glossary_term_translations (term_id, locale, name, definition, source_en_hash)
    values (v_term_id, v_locale, v_name, v_definition, v_source)
    on conflict (term_id, locale) do update
      set name = excluded.name,
          definition = excluded.definition,
          source_en_hash = excluded.source_en_hash;
  end loop;

  -- (8) Locales absent from the payload go (their forms cascade).
  delete from public.glossary_term_translations tr
  where tr.term_id = v_term_id
    and tr.locale <> all (v_locales);

  -- (9) Forms are replaced as a set: delete first, so a kept form never
  -- trips the unique index against itself.
  delete from public.glossary_term_forms f
  where f.term_id = v_term_id;

  insert into public.glossary_term_forms (term_id, locale, form)
  select v_term_id, el ->> 'locale', f.form
  from jsonb_array_elements(v_translations) as el
  cross join lateral jsonb_array_elements_text(el -> 'forms') as f (form);

  -- (10) The id and the new updated_at, for the next save.
  select t.updated_at into v_updated_at
  from public.glossary_terms t
  where t.id = v_term_id;

  return jsonb_build_object('id', v_term_id, 'updated_at', v_updated_at);
end;
$$;

comment on function public.admin_save_glossary_term(jsonb, uuid, timestamptz) is
  'Web admin save: writes one whole glossary term (term row, translations, forms) all or nothing, setting each translation''s source_en_hash (spec 0088 AC-6, AC-7, AC-11, AC-13).';

revoke all on function public.admin_save_glossary_term(jsonb, uuid, timestamptz) from public, anon;
grant execute on function public.admin_save_glossary_term(jsonb, uuid, timestamptz) to authenticated;

-- 5. admin_set_glossary_term_linked ----------------------------------------------------

create function public.admin_set_glossary_term_linked(
  p_term_id uuid,
  p_linked boolean,
  p_expected_updated_at timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_current timestamptz;
  v_updated_at timestamptz;
begin
  if not exists (
    select 1 from public.user_preferences up
    where up.user_id = (select auth.uid())
      and up.is_admin
  ) then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  if p_linked is null or p_expected_updated_at is null then
    raise exception 'malformed term' using errcode = '22023';
  end if;

  select t.updated_at into v_current
  from public.glossary_terms t
  where t.id = p_term_id
  for update;

  if not found then
    raise exception 'unknown term' using errcode = '22023';
  end if;
  if v_current <> p_expected_updated_at then
    raise exception 'term changed' using errcode = 'P0001';
  end if;

  update public.glossary_terms t
  set link_in_text = p_linked
  where t.id = p_term_id
  returning t.updated_at into v_updated_at;

  return jsonb_build_object('updated_at', v_updated_at);
end;
$$;

comment on function public.admin_set_glossary_term_linked(uuid, boolean, timestamptz) is
  'Web admin Hide and Show: sets link_in_text, checking updated_at first (spec 0088 AC-3, AC-11).';

revoke all on function public.admin_set_glossary_term_linked(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.admin_set_glossary_term_linked(uuid, boolean, timestamptz) to authenticated;

-- 6. admin_delete_glossary_term -------------------------------------------------------

create function public.admin_delete_glossary_term(p_term_id uuid)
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

  -- Translations and forms cascade. A term already gone is a no op (AC-12).
  delete from public.glossary_terms t
  where t.id = p_term_id;
end;
$$;

comment on function public.admin_delete_glossary_term(uuid) is
  'Web admin Delete term: removes the term, its translations, and its forms (spec 0088 AC-12).';

revoke all on function public.admin_delete_glossary_term(uuid) from public, anon;
grant execute on function public.admin_delete_glossary_term(uuid) to authenticated;

commit;
