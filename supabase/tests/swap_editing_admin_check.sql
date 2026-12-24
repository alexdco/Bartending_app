-- Hand run database checks for spec 0087 (swap editing admin page), build
-- plan task 1 (AC-1, AC-2, AC-6, AC-7, AC-9, AC-10, AC-12).
-- Paste into the Supabase SQL editor after applying
-- 20261207120000_swap_editing_admin.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every fixture ingredient and swap is rolled back. The
-- exception message IS the report: a PASS/FAIL line per check. Errors come
-- back as ERR:<sqlstate>:<message>.
-- Spec: docs/specs/0087-swap-editing-admin-page/index.md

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
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, coalesce(p_detail, 'null'));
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

-- An ingredient's swaps in rank order, as 'name@rank:ratio:note|...'.
create function pg_temp.swaps_of(p_ingredient uuid)
returns text
language sql
as $$
  select coalesce(string_agg(
    format('%s@%s:%s:%s', i.name, s.rank, s.ratio, coalesce(s.note, '-')), '|' order by s.rank), '')
  from public.ingredient_substitutes s
  join public.ingredients i on i.id = s.substitute_ingredient_id
  where s.ingredient_id = p_ingredient;
$$;

-- Calls the save RPC as the given user with a jsonb literal.
create function pg_temp.save(p_user uuid, p_ingredient uuid, p_swaps text)
returns text
language sql
as $$
  select pg_temp.run_as('authenticated', pg_temp.claims(p_user), format(
    'select public.admin_set_ingredient_substitutes(%L, %s)::text', p_ingredient, p_swaps));
$$;

create function pg_temp.swap(p_sub uuid, p_rank int, p_ratio numeric default 1, p_note text default null)
returns jsonb
language sql
as $$
  select jsonb_build_object('substitute_ingredient_id', p_sub, 'rank', p_rank, 'ratio', p_ratio, 'note', p_note);
$$;

do $check$
declare
  v_report text := '';
  v_res text;
  v_member uuid := gen_random_uuid();
  v_admin uuid;
  v_gin uuid := gen_random_uuid();
  v_lime uuid := gen_random_uuid();
  v_s1 uuid := gen_random_uuid();
  v_s2 uuid := gen_random_uuid();
  v_o1 uuid := gen_random_uuid();
  v_o2 uuid := gen_random_uuid();
  v_o3 uuid := gen_random_uuid();
  v_null uuid := gen_random_uuid();
  v_before text;
  v_hash text;
  v_count bigint;
  v_nine text;
begin
  select up.user_id into v_admin from public.user_preferences up where up.is_admin limit 1;
  if v_admin is null then
    raise exception 'no admin user found; this check needs one';
  end if;

  -- AC-10: backfill and paired check hold on the live rows.
  select count(*) into v_count from public.ingredients
  where (substitutes_reviewed_at is null) <> (substitutes_source is null);
  v_report := v_report || pg_temp.line(v_count = 0, 'AC-10 reviewed_at and source are null together on every row', v_count::text);

  v_report := v_report || pg_temp.line(
    (select condeferrable and condeferred from pg_constraint
      where conname = 'ingredient_substitutes_ingredient_rank_key'),
    'AC-12 rank key is deferrable initially deferred', 'pg_constraint');

  -- Fixtures, written as the table owner.
  insert into public.ingredients (id, name, category, allergens) values
    (v_gin, 'Zz swapcheck gin', 'spirit', '{}'),
    (v_lime, 'Zz swapcheck lime', 'citrus', '{}'),
    (v_s1, 'Zz swapcheck spirit one', 'spirit', '{}'),
    (v_s2, 'Zz swapcheck spirit two', 'liqueur', '{}'),
    (v_o1, 'Zz swapcheck other one', 'other', '{}'),
    (v_o2, 'Zz swapcheck other two', 'citrus', '{milk}'),
    (v_o3, 'Zz swapcheck other three', 'other', null),
    (v_null, 'Zz swapcheck unset', null, null);

  v_res := pg_temp.try(format(
    'update public.ingredients set substitutes_reviewed_at = now() where id = %L', v_lime));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%',
    'AC-10 reviewed_at without source is rejected', v_res);

  -- AC-1: only admins call the RPCs.
  v_res := pg_temp.save(v_member, v_lime, '''[]''::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 member save refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member), format(
    'select public.admin_clear_ingredient_substitutes_review(%L)::text', v_lime));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 member clear refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_member),
    'select count(*)::text from public.admin_list_ingredient_substitutes()');
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 member list refused', v_res);
  v_res := pg_temp.run_as('anon', null, format(
    'select public.admin_set_ingredient_substitutes(%L, ''[]''::jsonb)::text', v_lime));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-1 guest save refused', v_res);

  -- AC-9: no direct client writes.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'insert into public.ingredient_substitutes (ingredient_id, substitute_ingredient_id, rank) values (%L, %L, 1)',
    v_lime, v_o1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:42501:%', 'AC-9 direct insert refused even for an admin', v_res);

  -- AC-6: a save writes exactly the list and stamps admin.
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o1, 1, 1, '  Zz note a  '), pg_temp.swap(v_o2, 2, 0.333)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and pg_temp.swaps_of(v_lime) = 'Zz swapcheck other one@1:1.00:Zz note a|Zz swapcheck other two@2:0.33:-'
      and (select substitutes_source = 'admin' and substitutes_reviewed_at is not null
           from public.ingredients where id = v_lime),
    'AC-6 save writes the list (trimmed note, rounded ratio) and stamps admin', v_res || ' ' || pg_temp.swaps_of(v_lime));

  -- AC-6: a reorder keeps an unchanged note's translations valid.
  insert into public.ingredient_substitute_translations
    (ingredient_id, substitute_ingredient_id, locale, note, source_note_hash)
  values (v_lime, v_o1, 'es', 'Zz nota a', md5('Zz note a'));
  select note_hash into v_hash from public.ingredient_substitutes
  where ingredient_id = v_lime and substitute_ingredient_id = v_o1;

  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o2, 1, 0.33), pg_temp.swap(v_o1, 2, 1, 'Zz note a')))::text || '::jsonb');
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and pg_temp.swaps_of(v_lime) = 'Zz swapcheck other two@1:0.33:-|Zz swapcheck other one@2:1.00:Zz note a'
      and exists (
        select 1 from public.ingredient_substitute_translations t
        join public.ingredient_substitutes s using (ingredient_id, substitute_ingredient_id)
        where t.ingredient_id = v_lime and t.substitute_ingredient_id = v_o1
          and t.source_note_hash = s.note_hash and s.note_hash = v_hash),
    'AC-6 swapping two ranks keeps the unchanged note''s translation current', v_res || ' ' || pg_temp.swaps_of(v_lime));

  v_res := pg_temp.try('set constraints public.ingredient_substitutes_ingredient_rank_key immediate');
  v_report := v_report || pg_temp.line(v_res = 'ok', 'AC-12 the deferred rank key holds after the reorder', v_res);
  perform pg_temp.try('set constraints public.ingredient_substitutes_ingredient_rank_key deferred');

  -- AC-6: an edited note keeps the translation row but it goes stale.
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o2, 1, 0.33), pg_temp.swap(v_o1, 2, 1, 'Zz note b')))::text || '::jsonb');
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and exists (
        select 1 from public.ingredient_substitute_translations t
        join public.ingredient_substitutes s using (ingredient_id, substitute_ingredient_id)
        where t.ingredient_id = v_lime and t.substitute_ingredient_id = v_o1
          and t.source_note_hash <> s.note_hash),
    'AC-6 an edited note keeps its translation row, now stale', v_res);

  -- AC-6: a removed swap goes, translations included.
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o2, 1, 0.33)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR'
      and pg_temp.swaps_of(v_lime) = 'Zz swapcheck other two@1:0.33:-'
      and not exists (select 1 from public.ingredient_substitute_translations where ingredient_id = v_lime),
    'AC-6 a removed swap is deleted with its translations', v_res || ' ' || pg_temp.swaps_of(v_lime));

  -- AC-9: every rule rejects with 22023 and writes nothing.
  v_before := pg_temp.swaps_of(v_lime);
  select quote_literal(jsonb_agg(pg_temp.swap(gen_random_uuid(), g)))::text || '::jsonb'
  into v_nine from generate_series(1, 9) g;

  v_res := pg_temp.save(v_admin, v_lime, 'null::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-9 null swap list', v_res);
  v_res := pg_temp.save(v_admin, v_lime, '''{}''::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-9 swap list that is not an array', v_res);
  v_res := pg_temp.save(v_admin, v_lime, format(
    '''[{"substitute_ingredient_id": "%s", "rank": "one", "ratio": 1}]''::jsonb', v_o1));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:malformed swap at index 0%', 'AC-9 malformed rank', v_res);
  v_res := pg_temp.save(v_admin, v_lime,
    '''[{"substitute_ingredient_id": "not-a-uuid", "rank": 1, "ratio": 1}]''::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:malformed swap at index 0%', 'AC-9 malformed id', v_res);
  v_res := pg_temp.save(v_admin, gen_random_uuid(), '''[]''::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:unknown ingredient%', 'AC-9 unknown ingredient', v_res);
  v_res := pg_temp.save(v_admin, v_lime, v_nine);
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:too many swaps%', 'AC-9 more than 8 entries', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(gen_random_uuid(), 1)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:unknown substitute%', 'AC-9 unknown substitute', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_lime, 1)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:self swap%', 'AC-9 self swap', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o1, 1), pg_temp.swap(v_o1, 2)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:duplicate substitute%', 'AC-9 duplicate substitute', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o1, 1, 4.5)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:ratio out of range at index 0%', 'AC-9 ratio out of range', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o1, 1, 1, repeat('x', 121))))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:note too long at index 0%', 'AC-9 note over 120', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_s1, 1)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:alcoholic substitute for non alcoholic%', 'AC-9 alcoholic swap on lime', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_null, 1)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:alcoholic substitute for non alcoholic%', 'AC-9 null category swap on lime', v_res);
  v_res := pg_temp.save(v_admin, v_lime, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o1, 1), pg_temp.swap(v_o2, 3)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:ranks break placement rule%', 'AC-9 lime ranks 1, 3', v_res);
  v_res := pg_temp.save(v_admin, v_gin, quote_literal(jsonb_build_array(
    pg_temp.swap(v_s1, 1), pg_temp.swap(v_s2, 3)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:ranks break placement rule%', 'AC-9 gin bar ranks 1, 3', v_res);
  v_res := pg_temp.save(v_admin, v_gin, quote_literal(jsonb_build_array(
    pg_temp.swap(v_o1, 1)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:ranks break placement rule%', 'AC-9 gin non alcoholic at rank 1', v_res);
  v_report := v_report || pg_temp.line(pg_temp.swaps_of(v_lime) = v_before and pg_temp.swaps_of(v_gin) = '',
    'AC-9 rejected saves wrote nothing', pg_temp.swaps_of(v_lime));

  -- AC-9: a valid alcoholic list with both sections.
  v_res := pg_temp.save(v_admin, v_gin, quote_literal(jsonb_build_array(
    pg_temp.swap(v_s2, 1), pg_temp.swap(v_s1, 2), pg_temp.swap(v_o1, 6), pg_temp.swap(v_o2, 7)))::text || '::jsonb');
  v_report := v_report || pg_temp.line(v_res !~ '^ERR' and pg_temp.swaps_of(v_gin) like '%spirit two@1%other two@7%',
    'AC-9 gin with bar 1 to 2 and non alcoholic 6 to 7 saves', v_res || ' ' || pg_temp.swaps_of(v_gin));

  -- AC-2: list RPC filters on the fixtures.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select count(*)::text from public.admin_list_ingredient_substitutes(''  zz SWAPCHECK '')');
  v_report := v_report || pg_temp.line(v_res = '8', 'AC-2 search is trimmed and case insensitive', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select count(*)::text from public.admin_list_ingredient_substitutes(''zz swap%'')');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-2 percent sign matches literally', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select string_agg(format(''%s:%s:%s:%s'', name, bar_count, na_count, source), '','' order by name) from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_not_reviewed => false) where source is not null');
  v_report := v_report || pg_temp.line(
    v_res = 'Zz swapcheck gin:2:2:admin,Zz swapcheck lime:1:0:admin',
    'AC-2 counts and review source', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select count(*)::text from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_not_reviewed => true)');
  v_report := v_report || pg_temp.line(v_res = '6', 'AC-2 Not reviewed filter', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select count(*)::text from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_used_live => true)');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-2 Used in a live recipe filter (fixtures are unused)', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select string_agg(name, '','' order by name) from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_missing_na => true)');
  v_report := v_report || pg_temp.line(
    v_res = 'Zz swapcheck spirit one,Zz swapcheck spirit two,Zz swapcheck unset',
    'AC-2 Alcoholic, no non alcoholic swap filter', v_res);

  -- Translations pending: a note with only an es translation is pending.
  update public.ingredient_substitutes set note = 'Zz pending'
  where ingredient_id = v_gin and substitute_ingredient_id = v_o1;
  insert into public.ingredient_substitute_translations
    (ingredient_id, substitute_ingredient_id, locale, note, source_note_hash)
  values (v_gin, v_o1, 'es', 'Zz pendiente', md5('Zz pending'));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select string_agg(name, '','' order by name) from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_translations_pending => true)');
  v_report := v_report || pg_temp.line(v_res = 'Zz swapcheck gin', 'AC-2 Translations pending (es only)', v_res);
  insert into public.ingredient_substitute_translations
    (ingredient_id, substitute_ingredient_id, locale, note, source_note_hash)
  select v_gin, v_o1, l.code, 'Zz done', md5('Zz pending')
  from public.supported_locales l where l.code not in ('en', 'es');
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select count(*)::text from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_translations_pending => true)');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-2 Translations pending clears once every locale matches', v_res);

  -- Doesn't fit: a substitute reclassified after the save.
  update public.ingredients set category = 'liqueur' where id = v_o2;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select string_agg(name, '','' order by name) from public.admin_list_ingredient_substitutes(''zz swapcheck'', p_doesnt_fit => true)');
  v_report := v_report || pg_temp.line(v_res = 'Zz swapcheck gin,Zz swapcheck lime',
    'AC-2 Doesn''t fit after a category change (gin rank 7, lime rank 1)', v_res);
  update public.ingredients set category = 'citrus' where id = v_o2;

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select count(*)::text from public.admin_list_ingredient_substitutes(p_page => -1)');
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-2 negative page refused', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin),
    'select (count(*) <= 50 and min(total_count) = max(total_count))::text from public.admin_list_ingredient_substitutes()');
  v_report := v_report || pg_temp.line(v_res = 'true', 'AC-2 pages of at most 50 with one total', v_res);

  -- AC-6: an empty save is a reviewed "no good substitute".
  v_res := pg_temp.save(v_admin, v_gin, '''[]''::jsonb');
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR' and pg_temp.swaps_of(v_gin) = ''
      and (select substitutes_source = 'admin' from public.ingredients where id = v_gin),
    'AC-6 empty save clears the list and stays reviewed by admin', v_res);

  -- AC-7: Mark as not reviewed keeps rows, clears both columns, then is a no op.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_clear_ingredient_substitutes_review(%L)::text', v_lime));
  v_report := v_report || pg_temp.line(
    v_res !~ '^ERR' and pg_temp.swaps_of(v_lime) = v_before
      and (select substitutes_source is null and substitutes_reviewed_at is null
           from public.ingredients where id = v_lime),
    'AC-7 clear keeps rows and nulls both columns', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_clear_ingredient_substitutes_review(%L)::text', v_lime));
  v_report := v_report || pg_temp.line(v_res !~ '^ERR', 'AC-7 clear on a not reviewed ingredient is a no op', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_admin), format(
    'select public.admin_clear_ingredient_substitutes_review(%L)::text', gen_random_uuid()));
  v_report := v_report || pg_temp.line(v_res like 'ERR:22023:%', 'AC-7 clear on an unknown ingredient', v_res);

  raise exception 'swap_editing_admin_check report:%', v_report;
end;
$check$;

rollback;
