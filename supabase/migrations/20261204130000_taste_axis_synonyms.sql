-- Spec 0081 (taste based discovery), build task 3: the reviewed synonym map.
-- Folds the free text taste tags into the eight quiz tastes (AC-19).
-- Spec: docs/specs/0081-taste-based-discovery/index.md
--
-- Every kind = 'taste' tag that existed on 2026-12-04 is listed below, with
-- the axis it counts as, or null when it is not one of the eight tastes
-- (flavor notes like vanilla, smoky, herbal; ingredient names like whiskey;
-- moods like complex or elegant). The eight core tags already map to
-- themselves (20261204120000_taste_profile.sql) and are not repeated.
--
-- Each mapping counts at full weight. The test for each one is the quiz's own
-- description of the taste, so a tag maps only when a user rating that taste
-- would expect it:
--   sweet       Sugar, syrups, and liqueurs up front
--   sour        Tart and bright, like lemon or lime
--   bitter      Bitter edges, like Campari or amaro
--   boozy       Spirit forward, with little to soften it
--   fruity      Juicy fruit flavors, like berry or pineapple
--   refreshing  Light, crisp, and easy to sip
--   creamy      Rich and smooth, with cream, milk, or egg
--   spicy       Heat or warm spice, like chili or ginger
--
-- Only tags still unmapped are touched, so this never overwrites an axis set
-- later (the admin picker, build task 7). The block at the end fails the
-- whole migration if a listed name is not a taste tag (a typo), and notes any
-- taste tag added since this list was drafted.
--
-- Applied by hand in the dashboard SQL editor, after the catalog owner's
-- review (approved 2026-12-04: smooth, rich, and warming set to null). Rollback: supabase/rollbacks/20261204130000_taste_axis_synonyms_down.sql.
-- Checks: supabase/tests/taste_profile_check.sql (AC-19 lines).

create temporary table taste_axis_seed (name text primary key, axis text);

insert into taste_axis_seed (name, axis) values
  -- sour: tart, acidic, lemon and lime
  ('tart', 'sour'),
  ('tangy', 'sour'),
  ('lightly tart', 'sour'),
  ('citrus', 'sour'),
  ('citrusy', 'sour'),
  ('lemon', 'sour'),
  ('lime', 'sour'),
  ('key lime', 'sour'),
  ('yuzu', 'sour'),
  ('zesty', 'sour'),
  ('bright', 'sour'),
  ('sharp', 'sour'),
  ('slightly acidic', 'sour'),
  ('vinegary', 'sour'),

  -- sweet: sugar, syrup, dessert
  ('lightly sweet', 'sweet'),
  ('slightly sweet', 'sweet'),
  ('delicately sweet', 'sweet'),
  ('dessert-like', 'sweet'),
  ('candy-like', 'sweet'),
  ('caramel', 'sweet'),
  ('honey', 'sweet'),
  ('brown sugar', 'sweet'),
  ('maple', 'sweet'),
  ('toasted sugar', 'sweet'),
  ('marshmallow', 'sweet'),
  ('white chocolate', 'sweet'),

  -- bitter
  ('bittersweet', 'bitter'),
  ('lightly bitter', 'bitter'),
  ('slightly bitter', 'bitter'),
  ('gentian', 'bitter'),

  -- boozy (shown as Strong)
  ('spirit-forward', 'boozy'),

  -- fruity: fruit flavors (lemon and lime are sour, above)
  ('juicy', 'fruity'),
  ('tropical', 'fruity'),
  ('lightly fruity', 'fruity'),
  ('orange', 'fruity'),
  ('blood orange', 'fruity'),
  ('grapefruit', 'fruity'),
  ('pink grapefruit', 'fruity'),
  ('cherry', 'fruity'),
  ('berry', 'fruity'),
  ('berry-like', 'fruity'),
  ('mixed berries', 'fruity'),
  ('cranberry', 'fruity'),
  ('raspberry', 'fruity'),
  ('strawberry', 'fruity'),
  ('blackberry', 'fruity'),
  ('blueberry', 'fruity'),
  ('blackcurrant', 'fruity'),
  ('sloe berry', 'fruity'),
  ('peach', 'fruity'),
  ('apricot', 'fruity'),
  ('apple', 'fruity'),
  ('green apple', 'fruity'),
  ('pear', 'fruity'),
  ('pineapple', 'fruity'),
  ('banana', 'fruity'),
  ('passion fruit', 'fruity'),
  ('pomegranate', 'fruity'),
  ('grape', 'fruity'),
  ('green grape', 'fruity'),
  ('white grape', 'fruity'),
  ('watermelon', 'fruity'),
  ('canary melon', 'fruity'),
  ('rhubarb', 'fruity'),

  -- refreshing: light, crisp, fizzy, cooling
  ('crisp', 'refreshing'),
  ('light', 'refreshing'),
  ('fresh', 'refreshing'),
  ('clean', 'refreshing'),
  ('effervescent', 'refreshing'),
  ('sparkling', 'refreshing'),
  ('fizzy', 'refreshing'),
  ('lightly fizzy', 'refreshing'),
  ('carbonated', 'refreshing'),
  ('cooling', 'refreshing'),
  ('cool', 'refreshing'),
  ('frozen', 'refreshing'),
  ('mint', 'refreshing'),
  ('minty', 'refreshing'),
  ('peppermint', 'refreshing'),
  ('menthol', 'refreshing'),
  ('cucumber', 'refreshing'),

  -- creamy: cream, milk, egg foam (smooth and rich stay null: on this
  -- catalog they tag Martinis and Bloody Marys, not creamy drinks)
  ('silky', 'creamy'),
  ('velvety', 'creamy'),
  ('cream', 'creamy'),
  ('milky', 'creamy'),
  ('lightly creamy', 'creamy'),
  ('creamy notes', 'creamy'),
  ('foamy', 'creamy'),
  ('frothy', 'creamy'),

  -- spicy: heat and warm spice
  ('spiced', 'spicy'),
  ('lightly spiced', 'spicy'),
  ('slightly spiced', 'spicy'),
  ('spice', 'spicy'),
  ('lightly spicy', 'spicy'),
  ('slightly spicy', 'spicy'),
  ('fiery', 'spicy'),
  ('peppery', 'spicy'),
  ('pink pepper', 'spicy'),
  ('white pepper', 'spicy'),
  ('ginger', 'spicy'),
  ('ginger-like', 'spicy'),
  ('cinnamon', 'spicy'),
  ('clove', 'spicy'),
  ('cardamom', 'spicy'),
  ('nutmeg', 'spicy'),
  ('jalapeño', 'spicy'),
  ('poblano chile', 'spicy'),

  -- null: flavor notes, aromas, and moods that are none of the eight
  ('aromatic', null),
  ('herbal', null),
  ('lightly herbal', null),
  ('botanical', null),
  ('juniper', null),
  ('floral', null),
  ('lightly floral', null),
  ('elderflower', null),
  ('rose', null),
  ('violet', null),
  ('lavender', null),
  ('orange blossom', null),
  ('ylang-ylang', null),
  ('bergamot', null),
  ('lemon verbena', null),
  ('lemongrass', null),
  ('basil', null),
  ('thai basil', null),
  ('thyme', null),
  ('rosemary', null),
  ('tarragon', null),
  ('shiso', null),
  ('coriander', null),
  ('caraway', null),
  ('anise', null),
  ('anise-like', null),
  ('licorice', null),
  ('saffron', null),
  ('vanilla', null),
  ('vanilla-like', null),
  ('coconut', null),
  ('almond', null),
  ('almond-like', null),
  ('amaretto', null),
  ('hazelnut', null),
  ('nutty', null),
  ('roasted nuts', null),
  ('chocolate', null),
  ('dark chocolate', null),
  ('mocha', null),
  ('coffee', null),
  ('coffee-like', null),
  ('roasted', null),
  ('malty', null),
  ('tea', null),
  ('black tea', null),
  ('earl grey', null),
  ('tea-forward', null),
  ('cola', null),
  ('root beer', null),
  ('agave', null),
  ('oak', null),
  ('toasted wood', null),
  ('smoky', null),
  ('smoke', null),
  ('peaty', null),
  ('earthy', null),
  ('slightly earthy', null),
  ('mushroom-like', null),
  ('huitlacoche', null),
  ('vegetal', null),
  ('green', null),
  ('grassy', null),
  ('celery', null),
  ('carrot', null),
  ('tomato', null),
  ('red bell pepper', null),
  ('sugar snap pea', null),
  ('blue corn', null),
  ('olive', null),
  ('savory', null),
  ('slightly savory', null),
  ('umami', null),
  ('salty', null),
  ('lightly salty', null),
  ('slightly salty', null),
  ('saline', null),
  ('briny', null),
  ('marine', null),
  ('oceanic', null),
  ('seaweed', null),
  ('mineral', null),
  ('blue cheese', null),
  ('dry', null),
  ('slightly dry', null),
  ('bold', null),
  ('robust', null),
  ('whiskey', null),
  ('bourbon', null),
  ('irish whiskey', null),
  ('tennessee whiskey', null),
  ('chartreuse', null),
  ('white wine', null),
  ('red wine', null),
  ('subtle vermouth', null),
  ('warm', null),
  ('warming', null),
  ('rich', null),
  ('smooth', null),
  ('comforting', null),
  ('indulgent', null),
  ('complex', null),
  ('elegant', null),
  ('delicate', null);

update public.tags t
set taste_axis = s.axis
from taste_axis_seed s
where t.kind = 'taste'
  and t.normalized_name = s.name
  and s.axis is not null
  and t.taste_axis is null;

do $assert$
declare
  v_missing text;
  v_unlisted text;
begin
  select string_agg(s.name, ', ' order by s.name) into v_missing
  from taste_axis_seed s
  where not exists (
    select 1 from public.tags t where t.kind = 'taste' and t.normalized_name = s.name
  );
  if v_missing is not null then
    raise exception 'taste_axis seed names with no taste tag: %', v_missing;
  end if;

  select string_agg(t.normalized_name, ', ' order by t.normalized_name) into v_unlisted
  from public.tags t
  where t.kind = 'taste'
    and t.normalized_name not in ('sweet', 'sour', 'bitter', 'boozy', 'refreshing', 'fruity', 'spicy', 'creamy')
    and not exists (select 1 from taste_axis_seed s where s.name = t.normalized_name);
  if v_unlisted is not null then
    raise notice 'taste tags added since the seed was drafted (left unmapped): %', v_unlisted;
  end if;
end;
$assert$;

drop table taste_axis_seed;
