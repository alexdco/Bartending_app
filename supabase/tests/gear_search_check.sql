-- Hand run database checks for spec 0075 (filter by glassware and tools),
-- build plan task 1 (AC-1 to AC-3, AC-5 to AC-7, AC-11, AC-14, AC-15).
-- Paste into the Supabase SQL editor after applying
-- 20261201120000_gear_search.sql.
--
-- Runs inside begin ... rollback. The DO block always ends by raising an
-- exception, so every seeded user and gear row is rolled back. The exception
-- message IS the report: a PASS/FAIL line per check. Errors come back as
-- ERR:<sqlstate>:<message>.
-- pg_temp.search_recipes_old is search_recipes exactly as it was before the
-- migration (from 20261119140000_mocktails_only_search_detail.sql), so
-- default calls are compared with it (AC-5).
-- Spec: docs/specs/0075-filter-glassware-tools/index.md

begin;

create function pg_temp.search_recipes_old(
  query text default ''::text,
  status_filter text default null::text,
  page_limit integer default 20,
  page_offset integer default 0,
  locale text default 'en'::text,
  sort_order text default 'popular'::text,
  mocktails_only boolean default false
)
returns table (id uuid, name text, image_url text, alcoholic_status text, base_name text)
language sql
stable
set search_path = ''
as $function$
  with resolved_locale as (
    select public.resolve_locale(locale) as locale,
           public.locale_search_config(locale) as cfg
  ),
  cjk_query as (
    select public.search_fold(query) as folded,
           public.has_cjk(query) and public.search_fold(query) <> '' as active
  ),
  name_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           0 as match_bucket,
           greatest(
             ts_rank(r.name_search, websearch_to_tsquery('english', query), 1),
             coalesce(ts_rank(rt.name_search, websearch_to_tsquery((select cfg from resolved_locale), query), 1), 0)
           ) as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and (
        r.name_search @@ websearch_to_tsquery('english', query)
        or (rt.name_search is not null and rt.name_search @@ websearch_to_tsquery((select cfg from resolved_locale), query))
      )
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  name_trgm_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           extensions.word_similarity(query, r.name) as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and query operator(extensions.<%) r.name
      and r.id not in (select nm.id from name_matches nm)
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  name_cjk_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           (case when starts_with(public.search_fold(rt.name), (select folded from cjk_query))
                 then 1.0 else 0.5 end)::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where (select active from cjk_query)
      and r.deleted_at is null
      and rt.name is not null
      and strpos(public.search_fold(rt.name), (select folded from cjk_query)) > 0
      and r.id not in (select nm.id from name_matches nm)
      and r.id not in (select ntm.id from name_trgm_matches ntm)
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  -- Spec 0056 AC-12: a merged duplicate's old name finds the kept recipe.
  -- Same trigram rule and rank as name_trgm_matches; a recipe with several
  -- merge aliases takes its best one.
  alias_matches as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           1 as match_bucket,
           max(extensions.word_similarity(query, ra.alias))::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipe_aliases ra
    join public.recipes r on r.id = ra.recipe_id
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where ra.source = 'merge'
      and r.deleted_at is null
      and query <> ''
      and query operator(extensions.<%) ra.alias
      and r.id not in (select nm.id from name_matches nm)
      and r.id not in (select ntm.id from name_trgm_matches ntm)
      and r.id not in (select ncm.id from name_cjk_matches ncm)
      and (status_filter is null or r.alcoholic_status = status_filter)
    group by r.id, rt.name, r.name, r.image_url, r.alcoholic_status, r.fame_score
  ),
  ingredient_matches as (
    select distinct r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           2 as match_bucket,
           0::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    join public.recipe_ingredients ri on ri.recipe_id = r.id
    join public.ingredients i on i.id = ri.ingredient_id
    left join public.ingredient_translations it
      on it.ingredient_id = i.id and it.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query <> ''
      and (
        query operator(extensions.<%) i.name
        or (it.name is not null and query operator(extensions.<%) it.name)
        or ((select active from cjk_query)
            and it.name is not null
            and strpos(public.search_fold(it.name), (select folded from cjk_query)) > 0)
      )
      and r.id not in (select nm.id from name_matches nm)
      and r.id not in (select ntm.id from name_trgm_matches ntm)
      and r.id not in (select ncm.id from name_cjk_matches ncm)
      and r.id not in (select am.id from alias_matches am)
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  browse_all as (
    select r.id,
           coalesce(rt.name, r.name) as name,
           r.image_url, r.alcoholic_status,
           0 as match_bucket,
           0::real as rank,
           r.fame_score,
           r.name as base_name
    from public.recipes r
    left join public.recipe_translations rt
      on rt.recipe_id = r.id and rt.locale = (select locale from resolved_locale)
    where r.deleted_at is null
      and query = ''
      and (status_filter is null or r.alcoholic_status = status_filter)
  ),
  combined as (
    select * from name_matches
    union all
    select * from name_trgm_matches
    union all
    select * from name_cjk_matches
    union all
    select * from alias_matches
    union all
    select * from ingredient_matches
    union all
    select * from browse_all
  ),
  -- Spec 0061: which order to use, and which alphabet A to Z compares in.
  -- Any value other than exactly 'az' is Popular (AC-14, same rule as
  -- parseSearchSort). resolve_locale returns null for English.
  sort_key as (
    select (select rl.locale from resolved_locale rl) as loc,
           search_recipes_old.sort_order = 'az' as az
  )
  select c.id, c.name, c.image_url, c.alcoholic_status, c.base_name
  from combined c
  cross join sort_key s
  -- Spec 0063 AC-5: filtered before limit and offset, so a page holds up to
  -- page_limit mocktail safe recipes. False (the default) keeps every row.
  where not search_recipes_old.mocktails_only
     or c.id in (select ms.id from public.mocktail_safe_recipes ms)
  -- Popular: every A to Z term is null, so this is the pre 0061 order exactly
  -- (AC-3). A to Z: match bucket, then the displayed name under the locale's
  -- ICU collation (AC-4 to AC-6). COLLATE needs a literal, hence one term per
  -- locale; only one is ever non null. Keep in sync with SUPPORTED_LOCALES.
  order by
    c.match_bucket asc,
    case when s.az then null else c.rank end desc,
    case when s.az then null else c.fame_score end desc nulls last,
    (case when s.az and s.loc is null then c.name end) collate "en-x-icu",
    (case when s.az and s.loc = 'es' then c.name end) collate "es-x-icu",
    (case when s.az and s.loc = 'pt' then c.name end) collate "pt-x-icu",
    (case when s.az and s.loc = 'fr' then c.name end) collate "fr-x-icu",
    (case when s.az and s.loc = 'ru' then c.name end) collate "ru-x-icu",
    (case when s.az and s.loc = 'hi' then c.name end) collate "hi-x-icu",
    (case when s.az and s.loc = 'ja' then c.name end) collate "ja-x-icu",
    (case when s.az and s.loc = 'ko' then c.name end) collate "ko-x-icu",
    (case when s.az and s.loc = 'zh' then c.name end) collate "zh-Hans-x-icu",
    c.name asc,
    c.id asc
  limit least(greatest(page_limit, 1), 50)
  offset greatest(page_offset, 0);
$function$;

create function pg_temp.run_as(p_role text, p_claims jsonb, p_sql text)
returns text
language plpgsql
as $$
declare
  v_out text;
begin
  perform set_config('request.jwt.claims', coalesce(p_claims::text, ''), true);
  execute format('set local role %I', p_role);
  -- EXECUTE ... INTO fails on a write with no RETURNING ("INTO used with a
  -- command that cannot return data"), and the exception block then rolls
  -- the write back. So give such writes a RETURNING.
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
  select format(E'\n%s %s (%s)', case when p_ok then 'PASS' else 'FAIL' end, p_label, p_detail);
$$;

-- A setup step: empty when it worked, a FAIL line when it errored.
create function pg_temp.must(p_res text)
returns text
language sql
as $$
  select case when p_res like 'ERR:%' then format(E'\nFAIL setup step (%s)', p_res) else '' end;
$$;

-- A search call as text: id|missing_tools (joined by +)|missing_glass_family
-- per row (spec 0094), then
-- the hidden_by_gear of the first row.
create function pg_temp.gear_sql(p_args text)
returns text
language sql
as $$
  select format(
    'select coalesce(string_agg(s.id::text || ''|'' || coalesce(array_to_string(s.missing_tools, ''+''), ''-'') || ''|'' || coalesce(s.missing_glass_family, ''-''), '','' order by s.ord), '''') || ''#'' || coalesce(min(s.hidden_by_gear)::text, ''none'') || ''#'' || count(*)::text from (select x.*, row_number() over () as ord from public.search_recipes(%s) x) s',
    p_args);
$$;

do $check$
declare
  v_report text := '';
  v_a uuid := gen_random_uuid();
  v_b uuid := gen_random_uuid();
  v_res text;
  v_res2 text;
  v_ok boolean;
  v_bad int;
  v_case record;
  v_blend_total int;
  v_coupe uuid;
begin
  -- AC-1: no non catalog row left at a glass canonicalGlass would change.
  select count(*) into v_bad from public.recipes
  where source <> 'catalog' and glass = 'Highball Glass';
  v_report := v_report || pg_temp.line(v_bad = 0, 'AC-1 non catalog glass backfilled', v_bad::text);

  select count(*) into v_bad from (
    select lower(glass) from public.recipes where glass is not null
    group by lower(glass) having count(distinct glass) > 1
  ) d;
  v_report := v_report || format(E'\nINFO glass values differing only by case, any source (%s; catalog rows normalize on the next import, glass_family_of ignores case)', v_bad);

  -- AC-2: the family map, case insensitive, with null families.
  v_report := v_report || pg_temp.line(
    public.glass_family_of('HIGHBALL GLASS ') = 'tall'
      and public.glass_family_of('Coupe') = 'stemmed'
      and public.glass_family_of('Tiki mug') = 'mug'
      and public.glass_family_of('Old-fashioned glass') = 'short'
      and public.glass_family_of('Punch bowl') is null
      and public.glass_family_of('Mason jar') is null
      and public.glass_family_of('Mystery vessel') is null
      and public.glass_family_of(null) is null,
    'AC-2 glass_family_of map', 'fixed cases');

  -- AC-3: the method to tool rule.
  v_report := v_report || pg_temp.line(
    public.required_tool_of('shake') = 'shaker'
      and public.required_tool_of('stir') = 'mixing_glass'
      and public.required_tool_of('blend') = 'blender'
      and public.required_tool_of('build') is null
      and public.required_tool_of('layer') is null
      and public.required_tool_of(null) is null,
    'AC-3 required_tool_of rule', 'fixed cases');

  -- AC-5: default calls match the pre migration function, new columns null
  -- and hidden_by_gear 0. Also with use_gear on and no user_gear row.
  v_ok := true;
  for v_case in
    select q, st, srt, mo, loc, off
    from unnest(array['', 'margarita', 'lime', 'sour', 'xyznope']) q
    cross join unnest(array[null, 'alcoholic']) st
    cross join unnest(array['popular', 'az']) srt
    cross join unnest(array[false, true]) mo
    cross join unnest(array['en', 'es']) loc
    cross join unnest(array[0, 20]) off
  loop
    if exists (
      (select o.id, o.name, o.image_url, o.alcoholic_status, o.base_name, o.ord
       from pg_temp.search_recipes_old(v_case.q, v_case.st, 20, v_case.off, v_case.loc, v_case.srt, v_case.mo)
         with ordinality o(id, name, image_url, alcoholic_status, base_name, ord))
      except
      (select n.id, n.name, n.image_url, n.alcoholic_status, n.base_name, n.ord
       from public.search_recipes(v_case.q, v_case.st, 20, v_case.off, v_case.loc, v_case.srt, v_case.mo)
         with ordinality n(id, name, image_url, alcoholic_status, base_name, missing_tools, missing_glass_family, hidden_by_gear, ord))
    ) or (
      select count(*) from pg_temp.search_recipes_old(v_case.q, v_case.st, 20, v_case.off, v_case.loc, v_case.srt, v_case.mo)
    ) <> (
      select count(*) from public.search_recipes(v_case.q, v_case.st, 20, v_case.off, v_case.loc, v_case.srt, v_case.mo)
    ) or exists (
      select 1 from public.search_recipes(v_case.q, v_case.st, 20, v_case.off, v_case.loc, v_case.srt, v_case.mo) n
      where n.missing_tools is not null or n.missing_glass_family is not null or n.hidden_by_gear <> 0
    ) then
      v_ok := false;
      v_report := v_report || format(E'\n  differs: %s', v_case);
    end if;
  end loop;
  v_report := v_report || pg_temp.line(v_ok, 'AC-5 default calls equal the pre migration function', '160 calls');

  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at)
  values
    (v_a, 'authenticated', 'authenticated', false, now(), now()),
    (v_b, 'authenticated', 'authenticated', true, now(), now());

  -- AC-5: use_gear on, no row → same as the default call.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.gear_sql('''margarita'', null, 20, 0, ''en'', ''popular'', false, true'));
  v_res2 := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.gear_sql('''margarita'', null, 20, 0, ''en'', ''popular'', false, false'));
  v_report := v_report || pg_temp.line(v_res = v_res2 and v_res not like '%|shaker%', 'AC-5 use_gear with no row changes nothing', left(v_res, 60));

  -- AC-5: a row with both groups null also changes nothing.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('insert into public.user_gear (user_id, tools, glass_families, only_my_gear) values (%L, null, null, true)', v_a)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a), pg_temp.gear_sql('''margarita'', null, 20, 0, ''en'', ''popular'', false, true'));
  v_report := v_report || pg_temp.line(v_res = v_res2, 'AC-5 both groups null changes nothing, even with only_my_gear', left(v_res, 60));

  -- AC-3, AC-6: tools = {shaker}: no shaker or mixing glass chip, blend
  -- recipes need a blender.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.user_gear set tools = ''{shaker}'', only_my_gear = false where user_id = %L', v_a)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*) filter (where s.missing_tools && array[''shaker'', ''mixing_glass''])::text || '','' || count(*) filter (where ''blender'' = any (s.missing_tools))::text || '','' || count(*) filter (where r.method = ''blend'')::text from public.search_recipes('''', null, 50, 0, ''en'', ''popular'', false, true) s join public.recipes r on r.id = s.id');
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) = split_part(v_res, ',', 3),
    'AC-3 AC-6 shaker covers shake and stir; blend needs a blender', v_res);

  -- AC-3: tools = {mixing_glass}: stirred fine, shaken still needs a shaker.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.user_gear set tools = ''{mixing_glass}'' where user_id = %L', v_a)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select (count(*) filter (where r.method = ''stir'' and s.missing_tools && array[''shaker'', ''mixing_glass'', ''blender'']))::text || '','' || (count(*) filter (where r.method = ''shake'' and not (''shaker'' = any (coalesce(s.missing_tools, ''{}''::text[])))))::text from public.search_recipes('''', null, 50, 0, ''en'', ''popular'', false, true) s join public.recipes r on r.id = s.id');
  v_report := v_report || pg_temp.line(v_res = '0,0', 'AC-3 mixing glass does not cover shake', v_res);

  -- AC-7, AC-11: tools = {shaker}, only_my_gear on: no blend rows, a full
  -- page, hidden_by_gear = every blend recipe in browse all, plus (spec 0094)
  -- every recipe that needs a strainer or muddler, each counted once.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.user_gear set tools = ''{shaker}'', only_my_gear = true where user_id = %L', v_a)));
  select count(*) into v_blend_total from public.recipes
  where deleted_at is null
    and (method = 'blend' or coalesce(extra_tools, '{}'::text[]) && array['strainer', 'muddler']);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*) filter (where s.missing_tools is not null)::text || '','' || count(*)::text || '','' || min(s.hidden_by_gear)::text || '','' || max(s.hidden_by_gear)::text from public.search_recipes('''', null, 20, 0, ''en'', ''az'', false, true) s');
  v_report := v_report || pg_temp.line(
    v_res = format('0,20,%s,%s', v_blend_total, v_blend_total),
    'AC-7 AC-11 only_my_gear hides before paging, full page, hidden count', v_res || ' expected 0,20,' || v_blend_total);

  -- AC-7: the same in the popular branch, with a query.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.search_recipes(''daiquiri'', null, 50, 0, ''en'', ''popular'', false, true) s join public.recipes r on r.id = s.id where r.method = ''blend''');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 popular branch hides blend too', v_res);

  -- AC-6, AC-7: glass is soft. glass_families = {short}: a coupe drink is
  -- still listed, with a stemmed note.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.user_gear set glass_families = ''{short}'' where user_id = %L', v_a)));
  select r.id into v_coupe from public.recipes r
  where r.deleted_at is null and r.glass = 'Coupe' and r.method in ('shake', 'stir')
  order by r.name limit 1;
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('select coalesce(string_agg(coalesce(s.missing_glass_family, ''-''), '',''), ''absent'') from public.search_recipes(%L, null, 50, 0, ''en'', ''popular'', false, true) s where s.id = %L',
      (select name from public.recipes where id = v_coupe), v_coupe));
  v_report := v_report || pg_temp.line(v_res = 'stemmed', 'AC-6 AC-7 glass note shown, glass never hides', v_res);

  -- AC-6: glass_families = {} gives every recipe with a family a note.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.user_gear set glass_families = ''{}'' where user_id = %L', v_a)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*) filter (where s.missing_glass_family is distinct from public.glass_family_of(r.glass))::text from public.search_recipes('''', null, 50, 0, ''en'', ''popular'', false, true) s join public.recipes r on r.id = s.id');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-6 empty glass families notes every family', v_res);

  -- AC-11: tools = {}, toggle on, a query matching only tool drinks → empty
  -- page with hidden_by_gear > 0 is reported by the count on the default
  -- call; here: tools = {} hides every shake, stir, and blend recipe.
  v_report := v_report || pg_temp.must(pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    format('update public.user_gear set tools = ''{}'' where user_id = %L', v_a)));
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*)::text from public.search_recipes('''', null, 50, 0, ''en'', ''popular'', false, true) s join public.recipes r on r.id = s.id where r.method in (''shake'', ''stir'', ''blend'')');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-7 no tools hides every tool drink', v_res);

  -- AC-15: mocktails only and only_my_gear together.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_a),
    'select count(*) filter (where s.id not in (select ms.id from public.mocktail_safe_recipes ms) or r.method in (''shake'', ''stir'', ''blend''))::text || '','' || count(*)::text from public.search_recipes('''', null, 50, 0, ''en'', ''popular'', true, true) s join public.recipes r on r.id = s.id');
  v_report := v_report || pg_temp.line(split_part(v_res, ',', 1) = '0' and split_part(v_res, ',', 2) <> '0',
    'AC-15 mocktails and gear filters apply together', v_res);

  -- AC-14: owner only. B cannot read or change A's gear, and B's search
  -- never reflects A's gear.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('select count(*)::text from public.user_gear where user_id = %L', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-14 B cannot select A''s gear', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with u as (update public.user_gear set tools = ''{blender}'' where user_id = %L returning 1) select count(*)::text from u', v_a));
  v_report := v_report || pg_temp.line(v_res = '0' and (select tools from public.user_gear where user_id = v_a) = '{}'::text[],
    'AC-14 B cannot update A''s gear', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_gear (user_id, tools) values (%L, ''{blender}'')', v_a));
  v_report := v_report || pg_temp.line(v_res like 'ERR:%', 'AC-14 B cannot insert gear for A', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('with d as (delete from public.user_gear where user_id = %L returning 1) select count(*)::text from d', v_a));
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-14 B cannot delete A''s gear', v_res);

  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b), pg_temp.gear_sql('''margarita'', null, 20, 0, ''en'', ''popular'', false, true'));
  v_report := v_report || pg_temp.line(v_res = v_res2, 'AC-14 B''s search ignores A''s gear', left(v_res, 60));

  -- AC-14: anon. Reads zero rows, cannot write, and search with use_gear
  -- runs without error as unset.
  v_res := pg_temp.run_as('anon', null, 'select count(*)::text from public.user_gear');
  v_report := v_report || pg_temp.line(v_res = '0', 'AC-14 anon reads no gear', v_res);

  v_res := pg_temp.run_as('anon', null, format('insert into public.user_gear (user_id) values (%L)', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:%', 'AC-14 anon cannot write gear', v_res);

  v_res := pg_temp.run_as('anon', null, pg_temp.gear_sql('''margarita'', null, 20, 0, ''en'', ''popular'', false, true'));
  v_report := v_report || pg_temp.line(v_res = v_res2, 'AC-14 anon search with use_gear is unset, no error', left(v_res, 60));

  v_res := pg_temp.run_as('anon', null, pg_temp.gear_sql('''margarita'', null, 20, 0, ''en'', ''popular'', false, false'));
  v_report := v_report || pg_temp.line(v_res = v_res2, 'AC-5 anon default search still works', left(v_res, 60));

  -- Check constraints: only known keys.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_gear (user_id, tools) values (%L, ''{bar_spoon}'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'unknown tool rejected', v_res);
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_gear (user_id, glass_families) values (%L, ''{goblet}'')', v_b));
  v_report := v_report || pg_temp.line(v_res like 'ERR:23514:%', 'unknown glass family rejected', v_res);

  -- B, a guest, can save gear (AC-4); updated_at moves on update.
  v_res := pg_temp.run_as('authenticated', pg_temp.claims(v_b),
    format('insert into public.user_gear (user_id, tools) values (%L, ''{blender}'') on conflict (user_id) do update set tools = excluded.tools returning updated_at::text', v_b));
  v_report := v_report || pg_temp.line(v_res not like 'ERR:%', 'AC-4 a guest can save gear', v_res);

  -- Cascade: deleting the user removes the gear.
  delete from auth.users where id = v_b;
  v_report := v_report || pg_temp.line(not exists (select 1 from public.user_gear where user_id = v_b),
    'user delete cascades to user_gear', 'fk');

  raise exception 'gear_search_check report:%', v_report;
end;
$check$;

rollback;
