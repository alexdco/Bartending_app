-- Homemade syrup tracker seed (spec 0082 build plan task 6, AC-13).
--
-- Tags exactly the rows approved in
-- docs/specs/0082-homemade-syrup-tracker/syrup-kind-proposals.json (engineer
-- approved as drafted, 2026-12-05), matched by normalized_name. Junk measure
-- rows and store bought products in that file's "excluded" list stay null.
-- Fails whole if any approved name matches no row or more than one, so a
-- catalog change can never tag half the list.
--
-- Applied by hand in the dashboard SQL editor, after
-- 20261204170000_homemade_syrup_tracker.sql. Rollback:
-- supabase/rollbacks/20261205120000_homemade_syrup_seed_down.sql.
-- Spec: docs/specs/0082-homemade-syrup-tracker/index.md

begin;

create temporary table approved_syrup_kinds (normalized_name text primary key, kind text not null)
  on commit drop;

insert into approved_syrup_kinds (normalized_name, kind) values
    ('simple syrup', 'simple'),
    ('sugar syrup', 'simple'),
    ('grenadine', 'grenadine'),
    ('spiced grenadine', 'grenadine'),
    ('honey syrup', 'honey'),
    ('orgeat syrup', 'orgeat'),
    ('honey-lavender syrup', 'flavored'),
    ('horseradish-infused honey syrup', 'flavored'),
    ('mint simple syrup', 'flavored'),
    ('mint syrup', 'flavored'),
    ('lemongrass simple syrup', 'flavored'),
    ('blueberry simple syrup (homemade recipe below)', 'flavored'),
    ('ginger syrup', 'flavored'),
    ('raspberry syrup', 'flavored'),
    ('pineapple syrup', 'flavored'),
    ('passion fruit syrup', 'flavored'),
    ('vanilla syrup', 'flavored'),
    ('lime syrup', 'flavored'),
    ('lavender syrup', 'flavored'),
    ('rosemary syrup', 'flavored'),
    ('coriander syrup', 'flavored'),
    ('galangal syrup', 'flavored'),
    ('celery syrup', 'flavored'),
    ('saffron syrup', 'flavored'),
    ('bamboo leaf syrup', 'flavored'),
    ('canary melon syrup', 'flavored'),
    ('pickled jalapeño pepper syrup', 'flavored');

do $check$
declare
  v_bad text;
begin
  select string_agg(format('%s (%s matches)', a.normalized_name, coalesce(m.n, 0)), ', ')
  into v_bad
  from approved_syrup_kinds a
  left join (
    select i.normalized_name, count(*) as n
    from public.ingredients i
    group by i.normalized_name
  ) m on m.normalized_name = a.normalized_name
  where coalesce(m.n, 0) <> 1;

  if v_bad is not null then
    raise exception 'syrup seed: approved names must match exactly one ingredient: %', v_bad;
  end if;
end;
$check$;

update public.ingredients i
set syrup_kind = a.kind
from approved_syrup_kinds a
where i.normalized_name = a.normalized_name;

commit;
