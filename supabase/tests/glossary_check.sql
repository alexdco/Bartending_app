-- Hand run database checks for spec 0084 (technique glossary links), build
-- plan task 5 (AC-4, AC-5, AC-6, AC-12).
-- Paste into the Supabase SQL editor after applying
-- 20261205150000_technique_glossary.sql and the glossary seed migrations.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded term, article, and edited translation is rolled
-- back. The exception message IS the report: a PASS/FAIL line per check.
-- Errors come back as ERR:<sqlstate>:<message>.
-- Spec: docs/specs/0084-technique-glossary-links/index.md

begin;

create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_role);
  -- EXECUTE ... INTO needs a RETURNING on a write (see gear_search_check.sql).
  if p_sql ~* '^\s*(insert|update|delete)\M' and p_sql !~* '\mreturning\M' then
    p_sql := p_sql || ' returning 1';
  end if;
  begin
    execute p_sql into v_out;
  exception when others then
    execute 'reset role';
    return 'ERR:' || sqlstate || ':' || sqlerrm;
  end;
  execute 'reset role';
  return coalesce(v_out, 'ok');
end;
$$;

create function pg_temp.claims(p_user uuid)
returns jsonb
language sql
as $$
  select jsonb_build_object('sub', p_user, 'role', 'authenticated', 'is_anonymous', false);
$$;

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, coalesce(p_detail, 'null'));
$$;

-- Runs one statement as the table owner and returns 'ok' or ERR:<sqlstate>.
create function pg_temp.try(p_sql text)
returns text
language plpgsql
as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return 'ERR:' || sqlstate || ':' || sqlerrm;
end;
$$;

do $check$
declare
  v_report text := '';
  v_res text;
  v_user uuid := gen_random_uuid();
  v_published uuid;
  v_draft uuid;
  v_linked uuid;
  v_hidden uuid;
  v_formless uuid;
  v_draft_term uuid;
  v_recipe uuid;
  v_locale text;
begin
  -- Fixtures, written as the table owner (seed migrations are the only writer).
  -- summary: 70 to 160 trimmed characters (20261109120000_learn_articles_summary).
  insert into public.learn_articles (title, category, body_markdown, summary, status)
    values ('zz glossary check published', 'tools', 'body',
      'A throwaway article the glossary check creates and rolls back before it ends.', 'published')
    returning id into v_published;
  insert into public.learn_articles (title, category, body_markdown, summary, status)
    values ('zz glossary check draft', 'tools', 'body',
      'A throwaway article the glossary check creates and rolls back before it ends.', 'draft')
    returning id into v_draft;

  insert into public.glossary_terms (slug, link_in_text, learn_article_id)
    values ('zz-check-linked', true, v_published) returning id into v_linked;
  insert into public.glossary_terms (slug, link_in_text)
    values ('zz-check-hidden', false) returning id into v_hidden;
  insert into public.glossary_terms (slug, link_in_text)
    values ('zz-check-formless', true) returning id into v_formless;
  insert into public.glossary_terms (slug, link_in_text, learn_article_id)
    values ('zz-check-draft', true, v_draft) returning id into v_draft_term;

  insert into public.glossary_term_translations (term_id, locale, name, definition) values
    (v_linked, 'en', 'Zz linked', 'A check term.'),
    (v_hidden, 'en', 'Zz hidden', 'A check term.'),
    (v_formless, 'en', 'Zz formless', 'A check term.'),
    (v_draft_term, 'en', 'Zz draft', 'A check term.');
  insert into public.glossary_term_forms (term_id, locale, form) values
    (v_linked, 'en', 'zzcheckform'),
    (v_hidden, 'en', 'zzcheckhidden'),
    (v_draft_term, 'en', 'zzcheckdraft');

  -- AC-12: RLS is on for all three tables.
  v_report := v_report || pg_temp.line(
    (select bool_and(relrowsecurity) from pg_class
      where oid in ('public.glossary_terms'::regclass, 'public.glossary_term_translations'::regclass,
                    'public.glossary_term_forms'::regclass)),
    'AC-12 RLS enabled on the three glossary tables', 'pg_class');

  -- AC-12: anyone can read all three tables.
  v_res := pg_temp.run_as('anon', null,
    'select count(*)::text from public.glossary_terms where slug like ''zz-check-%''');
  v_report := v_report || pg_temp.line(v_res = '4', 'AC-12 a guest reads glossary_terms', v_res);
  v_res := pg_temp.run_as('anon', null,
    format('select count(*)::text from public.glossary_term_translations where term_id = %L', v_linked));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-12 a guest reads glossary_term_translations', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format('select count(*)::text from public.glossary_term_forms where term_id = %L', v_linked));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-12 a member reads glossary_term_forms', v_res);

  -- AC-12: no client can insert, update, or delete any of them.
  v_res := pg_temp.run_as('anon', null,
    'insert into public.glossary_terms (slug) values (''zz-check-guest'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 guest insert into glossary_terms refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    'insert into public.glossary_terms (slug) values (''zz-check-member'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 member insert into glossary_terms refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format('insert into public.glossary_term_translations (term_id, locale, name, definition) values (%L, ''es'', ''x'', ''y'')', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 member insert into glossary_term_translations refused', v_res);
  v_res := pg_temp.run_as('anon', null,
    format('insert into public.glossary_term_forms (term_id, locale, form) values (%L, ''en'', ''zzguestform'')', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 guest insert into glossary_term_forms refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format('update public.glossary_term_translations set definition = ''changed'' where term_id = %L', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 member update of a definition refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    format('delete from public.glossary_term_forms where term_id = %L', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 member delete of a form refused', v_res);
  v_res := pg_temp.run_as('anon', null,
    format('delete from public.glossary_terms where id = %L', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-12 guest delete of a term refused', v_res);

  -- AC-12: data rules.
  v_res := pg_temp.try('insert into public.glossary_terms (slug) values (''Zz-Check-Upper'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 an uppercase slug is rejected', v_res);
  v_res := pg_temp.try('insert into public.glossary_terms (slug) values (''zz--check'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 a slug with a double hyphen is rejected', v_res);
  v_res := pg_temp.try(format('insert into public.glossary_terms (slug) values (%L)', repeat('z', 61)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 a 61 character slug is rejected', v_res);
  v_res := pg_temp.try('insert into public.glossary_terms (slug) values (''zz-check-linked'')');
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-12 a duplicate slug is rejected', v_res);

  v_res := pg_temp.try(format(
    'insert into public.glossary_term_translations (term_id, locale, name, definition) values (%L, ''es'', ''   '', ''ok'')', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 a blank name is rejected', v_res);
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_translations (term_id, locale, name, definition) values (%L, ''es'', %L, ''ok'')', v_linked, repeat('n', 61)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 a 61 character name is rejected', v_res);
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_translations (term_id, locale, name, definition) values (%L, ''es'', ''ok'', %L)', v_linked, repeat('d', 281)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 a 281 character definition is rejected', v_res);
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_translations (term_id, locale, name, definition) values (%L, ''xx'', ''ok'', ''ok'')', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23503:%', 'AC-12 an unknown locale is rejected', v_res);

  v_res := pg_temp.try(format(
    'insert into public.glossary_term_forms (term_id, locale, form) values (%L, ''en'', ''zzcheck padded '')', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 an untrimmed form is rejected', v_res);
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_forms (term_id, locale, form) values (%L, ''en'', %L)', v_linked, repeat('f', 41)));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-12 a 41 character form is rejected', v_res);
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_forms (term_id, locale, form) values (%L, ''es'', ''zzcheckes'')', v_linked));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23503:%', 'AC-12 a form without a translation in its locale is rejected (composite FK)', v_res);
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_forms (term_id, locale, form) values (%L, ''en'', ''ZzCheckForm'')', v_formless));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%', 'AC-12 the same lowercased form in one locale is rejected across terms', v_res);

  -- AC-5: fetch_glossary returns only linkable terms.
  v_res := pg_temp.run_as('anon', null,
    'select string_agg(slug, '','' order by slug) from public.fetch_glossary(''en'') where slug like ''zz-check-%''');
  v_report := v_report || pg_temp.line(v_res = 'zz-check-draft,zz-check-linked',
    'AC-5 fetch_glossary(en) skips link_in_text false and formless terms', v_res);
  v_res := pg_temp.run_as('anon', null,
    'select count(*)::text from public.fetch_glossary(''es'') where slug like ''zz-check-%''');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-5 a term with no translation in a locale is not returned there', v_res);
  v_res := pg_temp.run_as('anon', null,
    'select array_to_string(forms, '','') from public.fetch_glossary(''en'') where slug = ''zz-check-linked''');
  v_report := v_report || pg_temp.line(v_res = 'zzcheckform', 'AC-5 forms are the term''s forms in that locale', v_res);
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.fetch_glossary(''xx'')');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-5 an unknown locale returns an empty set, not an error', v_res);
  v_report := v_report || pg_temp.line(
    has_function_privilege('anon', 'public.fetch_glossary(text)', 'execute')
      and has_function_privilege('authenticated', 'public.fetch_glossary(text)', 'execute'),
    'AC-12 guests and members can execute fetch_glossary', 'grants');

  -- AC-6: learn_article only while the article is published.
  v_res := pg_temp.run_as('anon', null,
    'select learn_article->>''category'' from public.fetch_glossary(''en'') where slug = ''zz-check-linked''');
  v_report := v_report || pg_temp.line(v_res = 'tools', 'AC-6 a published article comes back with its category', v_res);
  v_res := pg_temp.run_as('anon', null,
    'select coalesce(learn_article::text, ''none'') from public.fetch_glossary(''en'') where slug = ''zz-check-draft''');
  v_report := v_report || pg_temp.line(v_res = 'none', 'AC-6 a draft article gives no learn_article', v_res);
  update public.learn_articles set status = 'archived' where id = v_published;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_user),
    'select coalesce(learn_article::text, ''none'') from public.fetch_glossary(''en'') where slug = ''zz-check-linked''');
  v_report := v_report || pg_temp.line(v_res = 'none', 'AC-6 archiving the article removes learn_article', v_res);
  delete from public.learn_articles where id = v_published;
  v_report := v_report || pg_temp.line(
    (select learn_article_id is null from public.glossary_terms where id = v_linked),
    'AC-6 deleting the article sets learn_article_id to null', 'fk');

  -- AC-12: forms and translations cascade with their term.
  delete from public.glossary_terms where id = v_hidden;
  v_report := v_report || pg_temp.line(
    not exists (select 1 from public.glossary_term_forms where term_id = v_hidden)
      and not exists (select 1 from public.glossary_term_translations where term_id = v_hidden),
    'AC-12 deleting a term cascades to its translations and forms', 'fk');

  -- AC-4: instructions_locale. A catalog recipe with non blank instructions
  -- in a locale other than en.
  select rt.recipe_id, rt.locale into v_recipe, v_locale
  from public.recipe_translations rt
  join public.recipes r on r.id = rt.recipe_id
  where rt.locale <> 'en'
    and nullif(btrim(rt.instructions), '') is not null
    and r.source = 'catalog'
    and r.deleted_at is null
  order by rt.recipe_id, rt.locale
  limit 1;

  if v_recipe is null then
    v_report := v_report || E'\nFAIL setup step (no catalog recipe has translated instructions)';
  else
    v_res := pg_temp.run_as('anon', null,
      format('select instructions_locale from public.fetch_recipe_detail(%L, %L)', v_recipe, v_locale));
    v_report := v_report || pg_temp.line(v_res = v_locale,
      'AC-4 translated instructions return the requested locale', v_res);
    v_res := pg_temp.run_as('anon', null,
      format('select instructions_locale from public.fetch_recipe_detail(%L, ''en'')', v_recipe));
    v_report := v_report || pg_temp.line(v_res = 'en', 'AC-4 a request for en returns en', v_res);
    v_res := pg_temp.run_as('anon', null,
      format('select instructions_locale from public.fetch_recipe_detail(%L, ''xx'')', v_recipe));
    v_report := v_report || pg_temp.line(v_res = 'en', 'AC-4 an unknown locale returns en', v_res);

    -- Blank instructions in that locale fall back to the English text.
    update public.recipe_translations set instructions = '   '
      where recipe_id = v_recipe and locale = v_locale;
    v_res := pg_temp.run_as('anon', null,
      format('select instructions_locale from public.fetch_recipe_detail(%L, %L)', v_recipe, v_locale));
    v_report := v_report || pg_temp.line(v_res = 'en', 'AC-4 blank translated instructions return en', v_res);
    delete from public.recipe_translations
      where recipe_id = v_recipe and locale = v_locale;
    v_res := pg_temp.run_as('anon', null,
      format('select instructions_locale from public.fetch_recipe_detail(%L, %L)', v_recipe, v_locale));
    v_report := v_report || pg_temp.line(v_res = 'en', 'AC-4 a missing translation returns en', v_res);
  end if;

  raise exception 'glossary_check report:%', v_report;
end;
$check$;

rollback;
