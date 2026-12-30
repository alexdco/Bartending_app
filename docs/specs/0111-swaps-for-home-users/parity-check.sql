-- Spec 0111 AC-8 parity check for match_recipes_to_pantry.
--
-- Run it once BEFORE and once AFTER 20261229150000_home_swaps_drink_ideas.sql,
-- for the same user and the same pantry, and compare the hashes. Each row
-- hashes the full result of one call shape (every page, 50 rows at a time,
-- up to 2,000 rows) with owned_swap stripped from every missing item. The
-- rows, their order, missing_ratio, missing_tools, missing_glass_family,
-- hidden_by_gear, version, and paging must hash the same both times.
--
-- Set the user id on the line marked USER. Reads only, and the transaction
-- rolls back, so nothing is left behind.

begin;

select set_config(
  'request.jwt.claims',
  json_build_object(
    'sub', '00000000-0000-0000-0000-000000000000', -- USER: the auth.users id to check
    'role', 'authenticated'
  )::text,
  true
);
set local role authenticated;

with calls(call_name, mocktails_only, use_gear) as (
  values
    ('default', false, false),
    ('mocktails_only', true, false),
    ('use_gear', false, true)
),
pages as (
  select c.call_name, o.page_offset, m.*
  from calls c
  cross join generate_series(0, 1950, 50) as o(page_offset)
  cross join lateral (
    select
      r.*,
      row_number() over () as row_seq
    from public.match_recipes_to_pantry(
      max_ratio => 0.25,
      page_limit => 50,
      page_offset => o.page_offset,
      locale => 'en',
      mocktails_only => c.mocktails_only,
      use_gear => c.use_gear
    ) r
  ) m
),
stripped as (
  select
    p.call_name,
    p.page_offset,
    p.row_seq,
    concat_ws(
      '~',
      p.id, p.name, p.image_url, p.alcoholic_status, p.missing_ratio,
      (
        select coalesce(jsonb_agg(e.item - 'owned_swap' order by e.ord), '[]'::jsonb)
        from jsonb_array_elements(p.missing_ingredients) with ordinality as e(item, ord)
      ),
      p.base_name, p.missing_tools, p.missing_glass_family, p.hidden_by_gear, p.version
    ) as row_text
  from pages p
)
-- Every call shape is listed, an empty one included (0 rows, hash of '').
select
  c.call_name,
  count(s.row_text) as row_count,
  md5(coalesce(string_agg(s.row_text, '|' order by s.page_offset, s.row_seq), '')) as result_hash
from calls c
left join stripped s on s.call_name = c.call_name
group by c.call_name
order by c.call_name;

rollback;
