-- Hand run database checks for spec 0091 (translated merge aliases), build
-- task 2. Paste into the Supabase SQL editor after applying
-- 20261211120000_translated_merge_aliases.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded recipe, translation, and alias is rolled back.
-- The exception message IS the report: a PASS/FAIL/SKIP line per check.
--
-- Seeds as the owner (the SQL editor role skips row level security), then
-- runs every search as anon, where recipes_select hides soft deleted rows.
--
-- English merge alias checks need recipe_aliases to accept source = 'merge'
-- (spec 0056, 20261114180000_merge_aliases.sql). Where the live check
-- constraint does not allow it yet, those lines report SKIP, not FAIL.
-- Spec: docs/specs/0091-translated-merge-aliases.md

begin;

create function pg_temp.run_as(p_role text, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', '', true);
  execute format('set local role %I', p_role);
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

create function pg_temp.line(p_ok boolean, p_label text, p_detail text)
returns text
language sql
as $$
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

-- How many times a recipe appears in a default search (Popular, no filters).
create function pg_temp.hits_sql(p_query text, p_locale text, p_id uuid)
returns text
language sql
as $$
  select format(
    'select count(*)::text from public.search_recipes(%L, null, 50, 0, %L) x where x.id = %L',
    p_query, p_locale, p_id);
$$;

do $check$
declare
  v_report text := '';
  v_res text;
  v_res2 text;
  v_kept uuid := gen_random_uuid();
  v_hidden uuid := gen_random_uuid();
  v_hidden2 uuid := gen_random_uuid();
  v_hidden3 uuid := gen_random_uuid();
  v_orphan uuid := gen_random_uuid();
  v_merge_ok boolean;
begin
  -- Preconditions (AC-2): the helper's definer read relies on no FORCE RLS,
  -- and anon must really be unable to see a soft deleted recipe, so the
  -- checks below can't pass by accident.
  if (select relforcerowsecurity from pg_class where oid = 'public.recipes'::regclass) then
    raise exception 'translated_merge_aliases_check report:%',
      pg_temp.line(false, 'precondition recipes has no FORCE ROW LEVEL SECURITY', 'forced');
  end if;

  insert into public.recipes (id, source_id, name, instructions)
  values
    (v_kept, 'zz-0091-kept', 'Zqx Kept Test Drink', 'Stir.'),
    (v_hidden, 'zz-0091-hidden', 'Zqx Hidden Old', 'Stir.'),
    (v_hidden2, 'zz-0091-hidden2', 'Zqx Hidden Older', 'Stir.'),
    (v_hidden3, 'zz-0091-hidden3', 'Zqx Hidden Oldest', 'Stir.'),
    (v_orphan, 'zz-0091-orphan', 'Zqx Orphan', 'Stir.');

  update public.recipes set deleted_at = now(), merged_into_recipe_id = v_kept
  where id in (v_hidden, v_hidden2, v_hidden3);
  update public.recipes set deleted_at = now() where id = v_orphan;

  insert into public.recipe_translations (recipe_id, locale, name, instructions, source_name_hash)
  values
    (v_kept, 'es', 'Bebida Zqx Conservada', 'Remover.', 'x'),
    (v_hidden, 'es', 'Trago Antiguo Raro', 'Remover.', 'x'),
    (v_hidden, 'pt', 'Copo Velho Estranho', 'Mexer.', 'x'),
    (v_hidden, 'zh', '奇怪的旧杯子', '搅拌。', 'x'),
    (v_hidden2, 'es', 'Trago Antiguo Raro Dos', 'Remover.', 'x'),
    (v_hidden3, 'es', 'Bebida Zqx Conservada Vieja', 'Remover.', 'x'),
    (v_orphan, 'es', 'Zqx Huerfano Nombre', 'Remover.', 'x');

  v_merge_ok := (select pg_get_constraintdef(oid) like '%''merge''%'
                 from pg_constraint where conname = 'recipe_aliases_source_check');
  if v_merge_ok then
    insert into public.recipe_aliases (recipe_id, alias, source)
    values (v_kept, 'Zqx Hidden Old', 'merge');
  end if;

  v_res := pg_temp.run_as('anon', format('select count(*)::text from public.recipes where id = %L', v_hidden));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-2 precondition anon cannot see the hidden recipe', v_res);
  if v_res <> '0' then
    raise exception 'translated_merge_aliases_check report:%', v_report;
  end if;

  -- AC-1, AC-2: es old name finds the kept recipe as anon.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('trago antiguo raro', 'es', v_kept));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-1 AC-2 es old name finds the kept recipe as anon', v_res);

  -- AC-1: pt old name in pt.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('copo velho estranho', 'pt', v_kept));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-1 pt old name finds the kept recipe', v_res);

  -- AC-1: CJK substring of the zh old name.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('旧杯', 'zh', v_kept));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-1 zh CJK substring of the old name finds the kept recipe', v_res);

  -- AC-3: locale isolation, a pt query never reads the es old name.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('trago antiguo raro', 'pt', v_kept));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-3 pt query does not match the es old name', v_res);

  -- AC-6: English gets nothing from the helper.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('trago antiguo raro', 'en', v_kept));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-6 en query does not match an old translated name', v_res);

  -- AC-3: English merge aliases still match in every locale.
  if v_merge_ok then
    v_res := pg_temp.run_as('anon', pg_temp.hits_sql('zqx hidden old', 'en', v_kept));
    v_res2 := pg_temp.run_as('anon', pg_temp.hits_sql('zqx hidden old', 'pt', v_kept));
    v_report := v_report || pg_temp.line(v_res = '1' and v_res2 = '1',
      'AC-3 English merge alias still matches in en and pt', v_res || '/' || v_res2);
  else
    v_report := v_report || E'\nSKIP AC-3 English merge alias (recipe_aliases does not accept source = ''merge'' here; spec 0056 slice 5 not applied)';
  end if;

  -- AC-4: two matching old names (es) still return the kept recipe once.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('trago antiguo raro dos', 'es', v_kept));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-4 several matching old names return the kept recipe once', v_res);

  -- AC-4: matching its own translated name and an old name returns it once.
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('bebida zqx conservada', 'es', v_kept));
  v_report := v_report || pg_temp.line(v_res = '1', 'AC-4 own name plus old name returns the kept recipe once', v_res);

  -- AC-7: helper shape, definer, pinned search_path, grants.
  v_report := v_report || pg_temp.line(
    (select pg_get_function_result(p.oid) = 'TABLE(recipe_id uuid, alias text)'
            and p.prosecdef
            and p.proconfig @> array['search_path=""']
     from pg_proc p where p.oid = 'public.merge_alias_names(text)'::regprocedure),
    'AC-7 helper returns two columns, is definer, pins search_path', 'pg_proc');
  v_report := v_report || pg_temp.line(
    not has_function_privilege('public', 'public.merge_alias_names(text)', 'execute')
      and has_function_privilege('anon', 'public.merge_alias_names(text)', 'execute')
      and has_function_privilege('authenticated', 'public.merge_alias_names(text)', 'execute'),
    'AC-7 execute revoked from public, granted to anon and authenticated', 'grants');

  -- AC-7: as anon, only merged recipes' pairs; never an unmerged soft deleted one.
  v_res := pg_temp.run_as('anon', format(
    'select count(*)::text from public.merge_alias_names(%L) m where m.recipe_id = %L', 'es', v_kept));
  v_res2 := pg_temp.run_as('anon', format(
    'select count(*)::text from public.merge_alias_names(%L) m where m.alias = %L or m.recipe_id = %L',
    'es', 'Zqx Huerfano Nombre', v_orphan));
  v_report := v_report || pg_temp.line(v_res = '3' and v_res2 = '0',
    'AC-7 anon sees the 3 es old names, never the unmerged soft deleted one', v_res || '/' || v_res2);

  v_res := pg_temp.run_as('anon', 'select count(*)::text from public.merge_alias_names(null)');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 null locale returns no rows', v_res);

  -- AC-7: a kept recipe that is itself deleted lists no old names.
  update public.recipes set deleted_at = now() where id = v_kept;
  v_res := pg_temp.run_as('anon', format(
    'select count(*)::text from public.merge_alias_names(%L) m where m.recipe_id = %L', 'es', v_kept));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 deleted kept recipe lists no old names', v_res);
  update public.recipes set deleted_at = null where id = v_kept;

  -- AC-5: clearing the pointer stops the old name matching.
  update public.recipes set merged_into_recipe_id = null where id in (v_hidden, v_hidden2, v_hidden3);
  v_res := pg_temp.run_as('anon', pg_temp.hits_sql('trago antiguo raro', 'es', v_kept));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-5 cleared merge pointer stops the old name matching', v_res);

  raise exception 'translated_merge_aliases_check report:%', v_report;
end;
$check$;

rollback;
