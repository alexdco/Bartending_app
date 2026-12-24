-- Rollback for 20261208120000_glossary_admin.sql: removes the three glossary
-- admin RPCs, both checks, and both hash columns, and puts the "Seed only"
-- table comments back. Content edited in the admin stays (it lives in the
-- same tables).

begin;

drop function if exists public.admin_delete_glossary_term(uuid);
drop function if exists public.admin_set_glossary_term_linked(uuid, boolean, timestamptz);
drop function if exists public.admin_save_glossary_term(jsonb, uuid, timestamptz);

alter table public.glossary_term_forms
  drop constraint if exists glossary_term_forms_cjk_length;

alter table public.glossary_term_translations
  drop constraint if exists glossary_term_translations_source_en_hash_check;

alter table public.glossary_term_translations
  drop column if exists source_en_hash,
  drop column if exists content_hash;

comment on table public.glossary_terms is
  'Bar technique terms linked in recipe instructions and Learn articles (spec 0084). Seed only.';
comment on table public.glossary_term_translations is
  'A glossary term''s name and alcohol neutral definition in one locale (spec 0084). Seed only.';
comment on table public.glossary_term_forms is
  'Every way a glossary term is written in one locale''s text, matched after foldGlossaryText (spec 0084 AC-3). Seed only.';

commit;
