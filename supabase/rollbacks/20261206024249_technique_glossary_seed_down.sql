-- Rollback of 20261206024249_technique_glossary_seed.sql: removes the reviewed glossary and puts the
-- one term tracer seed back. Spec 0084.

begin;

delete from public.glossary_terms;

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

commit;
