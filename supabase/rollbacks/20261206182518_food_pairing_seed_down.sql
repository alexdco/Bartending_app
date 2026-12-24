-- Rollback of 20261206182518_food_pairing_seed.sql: clears every pairing and food, then puts the
-- three tracer foods back (the tracer recipe is left unpaired). Spec 0085.

begin;

update public.recipes r
set pairings_reviewed_at = null
where r.id in (select distinct p.recipe_id from public.recipe_food_pairings p);

delete from public.recipe_food_pairings;

-- Translations cascade.
delete from public.pairing_foods;

insert into public.pairing_foods (id, name, food_group, sort_order) values
  ('salted_nuts', 'Salted nuts', 'snack', 1),
  ('aged_cheddar', 'Aged cheddar', 'cheese', 1),
  ('dark_chocolate', 'Dark chocolate', 'dessert', 1);

insert into public.pairing_food_translations (food_id, locale, name) values
  ('salted_nuts', 'es', 'Frutos secos salados'),
  ('salted_nuts', 'pt', 'Castanhas salgadas'),
  ('salted_nuts', 'fr', 'Noix salées'),
  ('salted_nuts', 'ru', 'Солёные орехи'),
  ('salted_nuts', 'hi', 'नमकीन मेवे'),
  ('salted_nuts', 'ja', '塩味のナッツ'),
  ('salted_nuts', 'ko', '짭짤한 견과류'),
  ('salted_nuts', 'zh', '咸味坚果'),
  ('aged_cheddar', 'es', 'Queso cheddar curado'),
  ('aged_cheddar', 'pt', 'Queijo cheddar curado'),
  ('aged_cheddar', 'fr', 'Cheddar affiné'),
  ('aged_cheddar', 'ru', 'Выдержанный чеддер'),
  ('aged_cheddar', 'hi', 'पुराना चेडर चीज़'),
  ('aged_cheddar', 'ja', '熟成チェダーチーズ'),
  ('aged_cheddar', 'ko', '숙성 체다 치즈'),
  ('aged_cheddar', 'zh', '陈年切达奶酪'),
  ('dark_chocolate', 'es', 'Chocolate negro'),
  ('dark_chocolate', 'pt', 'Chocolate amargo'),
  ('dark_chocolate', 'fr', 'Chocolat noir'),
  ('dark_chocolate', 'ru', 'Тёмный шоколад'),
  ('dark_chocolate', 'hi', 'डार्क चॉकलेट'),
  ('dark_chocolate', 'ja', 'ダークチョコレート'),
  ('dark_chocolate', 'ko', '다크 초콜릿'),
  ('dark_chocolate', 'zh', '黑巧克力');

commit;
