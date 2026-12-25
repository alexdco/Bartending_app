-- Hand run database checks for spec 0088 (glossary admin tab): the hash
-- columns and checks, and the three admin RPCs (AC-1, AC-3, AC-6, AC-7,
-- AC-11, AC-12, AC-13).
-- Paste into the Supabase SQL editor after applying
-- 20261208120000_glossary_admin.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every fixture term is rolled back. The exception message IS
-- the report: a PASS/FAIL line per check. Errors come back as
-- ERR:<sqlstate>:<message>.
--
-- now() is fixed for the whole transaction, so a save here never moves
-- updated_at. The stale checks pass an older timestamp instead.
-- Spec: docs/specs/0088-glossary-admin-tab/index.md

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
  select format(E'\n%s %s (%s)', case when coalesce(p_ok, false) then 'PASS' else 'FAIL' end, p_label, coalesce(p_detail, 'null'));
$$;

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

-- One translation entry of a save payload.
create function pg_temp.tr(p_locale text, p_name text, p_definition text, p_forms text[], p_mark boolean default false)
returns jsonb
language sql
as $$
  select jsonb_build_object('locale', p_locale, 'name', p_name, 'definition', p_definition,
    'forms', to_jsonb(p_forms), 'mark_current', p_mark);
$$;

-- Calls the save RPC as the given user. Returns the RPC's jsonb as text, or ERR:...
create function pg_temp.save(p_user uuid, p_term uuid, p_expected timestamptz, p_payload jsonb)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user), format(
    'select public.admin_save_glossary_term(p_term => %L::jsonb, p_term_id => %L::uuid, p_expected_updated_at => %L::timestamptz)::text',
    p_payload, p_term, p_expected));
$$;

-- A term's forms in one locale, sorted, as 'a|b'.
create function pg_temp.forms_of(p_term uuid, p_locale text)
returns text
language sql
as $$
  select coalesce(string_agg(f.form, '|' order by f.form), '')
  from public.glossary_term_forms f
  where f.term_id = p_term and f.locale = p_locale;
$$;

-- A non English locale's status: current, stale, or missing.
create function pg_temp.status_of(p_term uuid, p_locale text)
returns text
language sql
as $$
  select coalesce((
    select case when tr.source_en_hash = en.content_hash then 'current' else 'stale' end
    from public.glossary_term_translations tr
    join public.glossary_term_translations en on en.term_id = tr.term_id and en.locale = 'en'
    where tr.term_id = p_term and tr.locale = p_locale
  ), 'missing');
$$;

do $check$
declare
  v_report text := '';
  v_res text;
  v_member uuid := gen_random_uuid();
  v_admin uuid;
  v_term uuid;
  v_other uuid;
  v_updated timestamptz;
  v_old timestamptz;
  v_en_hash text;
  v_count bigint;
  v_base jsonb;
begin
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  if v_admin is null then
    raise exception 'no admin user found; this check needs one';
  end if;

  -- AC-7, AC-13: the columns and checks on the live rows.
  select count(*) into v_count
  from public.glossary_term_translations
  where content_hash <> md5(btrim(name) || E'\n' || btrim(definition));
  v_report := v_report || pg_temp.line(v_count = 0, 'AC-7 content_hash is the trimmed name and definition hash', v_count::text);

  select count(*) into v_count
  from public.glossary_term_translations
  where (locale = 'en') <> (source_en_hash is null);
  v_report := v_report || pg_temp.line(v_count = 0, 'AC-13 source_en_hash is null exactly for en rows', v_count::text);

  select count(*) into v_count
  from public.glossary_term_forms
  where locale in ('ja', 'ko', 'zh') and char_length(form) < 2;
  v_report := v_report || pg_temp.line(v_count = 0, 'AC-13 no live ja, ko, zh form under 2 characters', v_count::text);

  -- AC-1: only admins call the RPCs.
  v_res := pg_temp.save(v_member, null, null, jsonb_build_object(
    'slug', 'zz-glossarycheck-member', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(pg_temp.tr('en', 'Zz', 'Zz def', '{}'))));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 member save refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    'select public.admin_set_glossary_term_linked(%L, false, now())::text', gen_random_uuid()));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 member hide refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    'select public.admin_delete_glossary_term(%L)::text', gen_random_uuid()));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 member delete refused', v_res);
  v_res := pg_temp.run_as('anon', null,
    'select public.admin_save_glossary_term(p_term => ''{}''::jsonb)::text');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 guest save refused', v_res);

  -- AC-13: create a term with English, Spanish, and Japanese.
  v_base := jsonb_build_object(
    'slug', 'zz-glossarycheck-term', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(
      pg_temp.tr('en', ' Zz check term ', 'Zz check definition. ', array['zzcheck alpha', 'zzcheck beta']),
      pg_temp.tr('es', 'Zz término', 'Zz definición.', array['zzcheck alfa']),
      pg_temp.tr('ja', 'Zzチェック', 'Zz定義。', array['ずずチェック'])));
  v_res := pg_temp.save(v_admin, null, null, v_base);
  v_term := (v_res::jsonb ->> 'id')::uuid;
  v_report := v_report || pg_temp.line(
    v_term is not null
      and (select slug from public.glossary_terms where id = v_term) = 'zz-glossarycheck-term'
      and (select name from public.glossary_term_translations where term_id = v_term and locale = 'en') = 'Zz check term'
      and pg_temp.forms_of(v_term, 'en') = 'zzcheck alpha|zzcheck beta'
      and pg_temp.status_of(v_term, 'es') = 'current'
      and pg_temp.status_of(v_term, 'ja') = 'current',
    'AC-6 create writes the term, trimmed text, forms, and current translations', v_res);

  -- A second term whose form the first can't take.
  v_res := pg_temp.save(v_admin, null, null, jsonb_build_object(
    'slug', 'zz-glossarycheck-other', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(pg_temp.tr('en', 'Zz other', 'Zz other def.', array['zzcheck gamma']))));
  v_other := (v_res::jsonb ->> 'id')::uuid;

  -- AC-13: the database checks and the RPC's own checks.
  v_res := pg_temp.try(format(
    'insert into public.glossary_term_forms (term_id, locale, form) values (%L, %L, %L)', v_term, 'ja', 'ず'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-13 a one character ja form is rejected by the table', v_res);
  v_res := pg_temp.try(format(
    'update public.glossary_term_translations set source_en_hash = null where term_id = %L and locale = %L', v_term, 'es'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-13 a non en row without source_en_hash is rejected', v_res);
  v_res := pg_temp.try(format(
    'update public.glossary_term_translations set source_en_hash = %L where term_id = %L and locale = %L', 'x', v_term, 'en'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'AC-13 an en row with source_en_hash is rejected', v_res);

  v_res := pg_temp.save(v_admin, null, null, jsonb_set(v_base, '{slug}', '"zz-glossarycheck-term"'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23505:%glossary_terms_slug_key%', 'AC-13 duplicate slug is 23505', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_set(v_base, '{slug}', '"Zz Bad Slug"'));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:bad slug', 'AC-13 bad slug', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_set(jsonb_set(v_base, '{slug}', '"zz-glossarycheck-noen"'),
    '{translations}', jsonb_build_array(pg_temp.tr('es', 'Zz', 'Zz', '{}'))));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:missing en', 'AC-13 missing en', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_set(jsonb_set(v_base, '{slug}', '"zz-glossarycheck-art"'),
    '{learn_article_id}', to_jsonb(gen_random_uuid()::text)));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:unknown learn article', 'AC-13 unknown Learn article', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_build_object(
    'slug', 'zz-glossarycheck-bad', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(jsonb_build_object('locale', 'en', 'name', 'Zz', 'definition', 'Zz', 'forms', null))));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:malformed term', 'AC-13 null forms is malformed', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_build_object(
    'slug', 'zz-glossarycheck-dup', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(pg_temp.tr('en', 'Zz', 'Zz', '{}'), pg_temp.tr('en', 'Zz', 'Zz', '{}'))));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:duplicate locale en', 'AC-13 locale listed twice', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_build_object(
    'slug', 'zz-glossarycheck-long', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(pg_temp.tr('en', repeat('z', 61), 'Zz', '{}'))));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:name length en', 'AC-13 name over 60 characters', v_res);
  v_res := pg_temp.save(v_admin, null, null, jsonb_build_object(
    'slug', 'zz-glossarycheck-zh', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(pg_temp.tr('en', 'Zz', 'Zz', '{}'), pg_temp.tr('zh', 'Zz', 'Zz', array['摇']))));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:bad form zh', 'AC-13 one character zh form through the RPC', v_res);

  -- AC-13: no direct client writes, even for an admin.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'insert into public.glossary_term_forms (term_id, locale, form) values (%L, %L, %L)', v_term, 'en', 'zzcheck direct'));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-13 direct form insert refused even for an admin', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'update public.glossary_terms set link_in_text = false where id = %L', v_term));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-13 direct term update refused even for an admin', v_res);

  -- AC-11: a stale or vanished term writes nothing.
  select updated_at into v_updated from public.glossary_terms where id = v_term;
  v_old := v_updated - interval '1 second';
  v_res := pg_temp.save(v_admin, v_term, v_old, v_base);
  v_report := v_report || pg_temp.line(v_res = 'ERR:P0001:term changed', 'AC-11 stale save refused', v_res);
  v_res := pg_temp.save(v_admin, gen_random_uuid(), v_updated, v_base);
  v_report := v_report || pg_temp.line(v_res = 'ERR:P0001:term changed', 'AC-11 save to a deleted term is stale', v_res);
  v_res := pg_temp.save(v_admin, v_term, null, v_base);
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:malformed term', 'AC-11 update without updated_at', v_res);

  -- AC-7: whitespace only English edits change nothing.
  v_res := pg_temp.save(v_admin, v_term, v_updated, jsonb_set(v_base, '{translations,0,definition}', '"Zz check definition.   "'));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR' and pg_temp.status_of(v_term, 'es') = 'current',
    'AC-7 a whitespace only English edit keeps translations current', v_res);

  -- AC-7: changing the English marks untouched locales stale; mark_current
  -- and an edited locale become current. The slug in the payload is ignored.
  v_res := pg_temp.save(v_admin, v_term, v_updated, jsonb_build_object(
    'slug', 'zz-glossarycheck-renamed', 'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(
      pg_temp.tr('en', 'Zz check term', 'Zz a new definition.', array['zzcheck alpha', 'zzcheck beta']),
      pg_temp.tr('es', 'Zz término', 'Zz definición.', array['zzcheck alfa']),
      pg_temp.tr('ja', 'Zzチェック', 'Zz定義。', array['ずずチェック'], true))));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and pg_temp.status_of(v_term, 'es') = 'stale'
      and pg_temp.status_of(v_term, 'ja') = 'current'
      and (select slug from public.glossary_terms where id = v_term) = 'zz-glossarycheck-term',
    'AC-7 English change: untouched es stale, marked ja current, slug unchanged', v_res);

  v_res := pg_temp.save(v_admin, v_term, v_updated, jsonb_build_object(
    'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(
      pg_temp.tr('en', 'Zz check term', 'Zz a new definition.', array['zzcheck alpha', 'zzcheck beta']),
      pg_temp.tr('es', 'Zz término', 'Zz una nueva definición.', array['zzcheck alfa']),
      pg_temp.tr('ja', 'Zzチェック', 'Zz定義。', array['ずずチェック']))));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR' and pg_temp.status_of(v_term, 'es') = 'current' and pg_temp.status_of(v_term, 'ja') = 'current',
    'AC-7 an edited es becomes current; an unchanged current ja stays current', v_res);

  -- AC-7: changing only forms never changes a status.
  v_res := pg_temp.save(v_admin, v_term, v_updated, jsonb_build_object(
    'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(
      pg_temp.tr('en', 'Zz check term', 'Zz a new definition.', array['zzcheck beta', 'zzcheck delta']),
      pg_temp.tr('es', 'Zz término', 'Zz una nueva definición.', '{}'),
      pg_temp.tr('ja', 'Zzチェック', 'Zz定義。', array['ずずチェック']))));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and pg_temp.forms_of(v_term, 'en') = 'zzcheck beta|zzcheck delta'
      and pg_temp.forms_of(v_term, 'es') = ''
      and pg_temp.status_of(v_term, 'es') = 'current',
    'AC-6 forms are replaced as a set; AC-7 a forms only change keeps status', v_res);

  -- AC-6: all or nothing: a clashing form leaves the term exactly as it was.
  select content_hash into v_en_hash from public.glossary_term_translations where term_id = v_term and locale = 'en';
  v_res := pg_temp.save(v_admin, v_term, v_updated, jsonb_build_object(
    'link_in_text', false, 'learn_article_id', null,
    'translations', jsonb_build_array(
      pg_temp.tr('en', 'Zz check term', 'Zz changed again.', array['ZZCHECK GAMMA']))));
  v_report := v_report || pg_temp.line(
    v_res like 'ERR:23505:%glossary_term_forms_locale_form_key%'
      and (select content_hash from public.glossary_term_translations where term_id = v_term and locale = 'en') = v_en_hash
      and (select link_in_text from public.glossary_terms where id = v_term)
      and pg_temp.forms_of(v_term, 'en') = 'zzcheck beta|zzcheck delta'
      and pg_temp.status_of(v_term, 'ja') = 'current',
    'AC-6 a clashing form is 23505 and writes nothing', v_res);

  -- AC-6: a locale left out of the payload is removed with its forms.
  v_res := pg_temp.save(v_admin, v_term, v_updated, jsonb_build_object(
    'link_in_text', true, 'learn_article_id', null,
    'translations', jsonb_build_array(
      pg_temp.tr('en', 'Zz check term', 'Zz a new definition.', array['zzcheck beta']),
      pg_temp.tr('es', 'Zz término', 'Zz una nueva definición.', '{}'))));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR' and pg_temp.status_of(v_term, 'ja') = 'missing' and pg_temp.forms_of(v_term, 'ja') = '',
    'AC-6 a locale left out is deleted with its forms', v_res);

  -- AC-3: Hide and Show.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_set_glossary_term_linked(%L, false, %L)::text', v_term, v_old));
  v_report := v_report || pg_temp.line(v_res = 'ERR:P0001:term changed', 'AC-11 stale hide refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_set_glossary_term_linked(%L, false, %L)::text', v_term, v_updated));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and not (select link_in_text from public.glossary_terms where id = v_term)
      and pg_temp.forms_of(v_term, 'en') = 'zzcheck beta',
    'AC-3 hide keeps translations and forms', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_set_glossary_term_linked(%L, true, now())::text', gen_random_uuid()));
  v_report := v_report || pg_temp.line(v_res = 'ERR:22023:unknown term', 'AC-3 hide of an unknown term', v_res);

  -- AC-12: delete cascades, and deleting again is a no op.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_delete_glossary_term(%L)::text', v_term));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and not exists (select 1 from public.glossary_terms where id = v_term)
      and not exists (select 1 from public.glossary_term_translations where term_id = v_term)
      and not exists (select 1 from public.glossary_term_forms where term_id = v_term),
    'AC-12 delete removes the term, translations, and forms', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_delete_glossary_term(%L)::text', v_term));
  v_report := v_report || pg_temp.line(v_res !~ '^ERR', 'AC-12 deleting a term already gone succeeds', v_res);

  raise exception 'glossary_admin_check report:%', v_report;
end;
$check$;

rollback;
