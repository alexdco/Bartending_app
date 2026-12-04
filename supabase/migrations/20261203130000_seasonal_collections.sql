-- Spec 0080 (drink of the day and seasonal picks), build plan task 2
-- (AC-7, AC-8, AC-13, AC-17).
--
-- Four small catalog tables define the seasonal collections:
--   seasonal_collections               one row per collection (slug, kind, priority, on/off)
--   seasonal_collection_tags           which tags put a drink in the collection (AC-8: any match)
--   seasonal_collection_windows        when the collection is in season, recurring or dated (AC-7)
--   seasonal_collection_translations   name and blurb per locale (AC-13)
--
-- Public catalog data: anyone may read, no client role may write (AC-17).
-- Every table revokes all from anon and authenticated, then grants select
-- only, so a client write fails with a permission error, not just an RLS
-- miss. Only migrations and the service role write these tables.
--
-- The functions that read them (active_seasonal_collection and friends) come
-- in later build plan tasks. Tags are matched by normalized_name; a tag that
-- does not exist is skipped, never an error.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261203130000_seasonal_collections_down.sql.
-- Checks: supabase/tests/seasonal_collections_check.sql.
-- Spec: docs/specs/0080-drink-day-seasonal-picks/index.md

begin;

-- 1. Tables ------------------------------------------------------------------

create table public.seasonal_collections (
  id uuid primary key default gen_random_uuid(),
  slug text not null,
  kind text not null,
  priority smallint not null default 0,
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint seasonal_collections_slug_key unique (slug),
  constraint seasonal_collections_slug_check
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  constraint seasonal_collections_kind_check
    check (kind in ('season', 'holiday'))
);

create trigger seasonal_collections_set_updated_at
  before update on public.seasonal_collections
  for each row
  execute function public.set_updated_at();

-- on delete cascade on tag_id: tag merges and deletes must never fail here;
-- a removed tag simply drops out of the collection.
create table public.seasonal_collection_tags (
  collection_id uuid not null
    references public.seasonal_collections (id) on delete cascade,
  tag_id uuid not null
    references public.tags (id) on delete cascade,
  primary key (collection_id, tag_id)
);

create index seasonal_collection_tags_tag_id_idx
  on public.seasonal_collection_tags (tag_id);

-- AC-7: each window has exactly one shape. Recurring: all four month/day
-- columns set, dates null (start after end means it wraps the year end).
-- Dated: both dates set with starts_on <= ends_on, month/day columns null.
create table public.seasonal_collection_windows (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null
    references public.seasonal_collections (id) on delete cascade,
  start_month smallint,
  start_day smallint,
  end_month smallint,
  end_day smallint,
  starts_on date,
  ends_on date,
  constraint seasonal_collection_windows_shape_check check (
    (
      start_month is not null and start_day is not null
      and end_month is not null and end_day is not null
      and start_month between 1 and 12 and end_month between 1 and 12
      and start_day between 1 and 31 and end_day between 1 and 31
      and starts_on is null and ends_on is null
    )
    or (
      start_month is null and start_day is null
      and end_month is null and end_day is null
      and starts_on is not null and ends_on is not null
      and starts_on <= ends_on
    )
  )
);

create index seasonal_collection_windows_collection_id_idx
  on public.seasonal_collection_windows (collection_id);

create table public.seasonal_collection_translations (
  collection_id uuid not null
    references public.seasonal_collections (id) on delete cascade,
  locale text not null
    references public.supported_locales (code),
  name text not null,
  description text not null,
  primary key (collection_id, locale),
  constraint seasonal_collection_translations_name_check
    check (char_length(name) between 1 and 80),
  constraint seasonal_collection_translations_description_check
    check (char_length(description) between 1 and 300)
);

-- 2. RLS and grants (AC-17) --------------------------------------------------

alter table public.seasonal_collections enable row level security;
alter table public.seasonal_collection_tags enable row level security;
alter table public.seasonal_collection_windows enable row level security;
alter table public.seasonal_collection_translations enable row level security;

create policy seasonal_collections_select on public.seasonal_collections
  for select to anon, authenticated using (true);
create policy seasonal_collection_tags_select on public.seasonal_collection_tags
  for select to anon, authenticated using (true);
create policy seasonal_collection_windows_select on public.seasonal_collection_windows
  for select to anon, authenticated using (true);
create policy seasonal_collection_translations_select on public.seasonal_collection_translations
  for select to anon, authenticated using (true);

-- New public tables grant everything to anon and authenticated by default,
-- so revoke first, then grant read only.
revoke all on
  public.seasonal_collections,
  public.seasonal_collection_tags,
  public.seasonal_collection_windows,
  public.seasonal_collection_translations
  from anon, authenticated;

grant select on
  public.seasonal_collections,
  public.seasonal_collection_tags,
  public.seasonal_collection_windows,
  public.seasonal_collection_translations
  to anon, authenticated;

-- 3. Seed: collections -------------------------------------------------------
-- Priority 20 goes to the earlier holiday in each pair that can overlap
-- (St. Patrick's over Easter, Cinco de Mayo over Mother's Day, Father's Day
-- over Fourth of July), so each holiday keeps its own day.

insert into public.seasonal_collections (slug, kind, priority) values
  ('spring',          'season',   0),
  ('summer',          'season',   0),
  ('fall',            'season',   0),
  ('winter',          'season',   0),
  ('new-years-eve',   'holiday', 10),
  ('valentines-day',  'holiday', 10),
  ('st-patricks-day', 'holiday', 20),
  ('easter',          'holiday', 10),
  ('cinco-de-mayo',   'holiday', 20),
  ('mothers-day',     'holiday', 10),
  ('memorial-day',    'holiday', 10),
  ('fathers-day',     'holiday', 20),
  ('fourth-of-july',  'holiday', 10),
  ('labor-day',       'holiday', 10),
  ('halloween',       'holiday', 10),
  ('thanksgiving',    'holiday', 10),
  ('christmas',       'holiday', 10);

-- 4. Seed: tags (AC-8) -------------------------------------------------------
-- Matched by normalized_name (lowercased name). The inner join skips a tag
-- that does not exist instead of failing.

insert into public.seasonal_collection_tags (collection_id, tag_id)
select c.id, t.id
from (values
  ('spring', 'Spring'),
  ('summer', 'Summer'),
  ('summer', 'Summer Cocktail'),
  ('summer', 'Summer Party'),
  ('summer', 'Summer BBQ'),
  ('summer', 'Pool Party'),
  ('summer', 'Beach Party'),
  ('summer', 'Beach'),
  ('fall', 'Fall'),
  ('fall', 'Autumn'),
  ('fall', 'Fall Cocktail'),
  ('fall', 'Fall Gathering'),
  ('fall', 'Autumn Gathering'),
  ('fall', 'Fall Brunch'),
  ('fall', 'Oktoberfest'),
  ('winter', 'Winter'),
  ('winter', 'Warming'),
  ('winter', 'Warm'),
  ('winter', 'Warm Cocktail'),
  ('winter', 'Winter Gathering'),
  ('winter', 'Winter Cocktail'),
  ('winter', 'Hot Cocktail'),
  ('winter', 'Hot Gin Drink'),
  ('new-years-eve', 'New Year''s Eve'),
  ('new-years-eve', 'New Year''s Day'),
  ('valentines-day', 'Valentine''s Day'),
  ('st-patricks-day', 'St. Patrick''s Day'),
  ('easter', 'Easter'),
  ('easter', 'Easter Brunch'),
  ('cinco-de-mayo', 'Cinco de Mayo'),
  ('mothers-day', 'Mother''s Day'),
  ('memorial-day', 'Memorial Day'),
  ('fathers-day', 'Father''s Day'),
  ('fourth-of-july', 'Fourth of July'),
  ('labor-day', 'Labor Day'),
  ('halloween', 'Halloween'),
  ('thanksgiving', 'Thanksgiving'),
  ('thanksgiving', 'Thanksgiving Brunch'),
  ('christmas', 'Christmas'),
  ('christmas', 'Christmas Eve'),
  ('christmas', 'Christmas Brunch'),
  ('christmas', 'Holiday Party'),
  ('christmas', 'Holiday Cocktail'),
  ('christmas', 'Holiday Gathering'),
  ('christmas', 'Holiday Brunch'),
  ('christmas', 'Holiday')
) as v (slug, tag_name)
join public.seasonal_collections c on c.slug = v.slug
join public.tags t on t.normalized_name = lower(v.tag_name)
on conflict do nothing;

-- 5. Seed: windows (AC-7) ----------------------------------------------------
-- Inclusive at both ends. Holidays run from 14 days before through the day.
-- Winter ends Feb 29, which also covers Feb 28 in non leap years. Movable
-- holidays get dated windows for 2027 to 2029 (spec Follow-up: seed 2030 on).

insert into public.seasonal_collection_windows
  (collection_id, start_month, start_day, end_month, end_day)
select c.id, v.sm, v.sd, v.em, v.ed
from (values
  ('spring',           3,  1,  5, 31),
  ('summer',           6,  1,  8, 31),
  ('fall',             9,  1, 11, 30),
  ('winter',          12,  1,  2, 29),
  ('new-years-eve',   12, 26,  1,  1),
  ('valentines-day',   2,  1,  2, 14),
  ('st-patricks-day',  3,  3,  3, 17),
  ('cinco-de-mayo',    4, 21,  5,  5),
  ('fourth-of-july',   6, 20,  7,  4),
  ('halloween',       10, 17, 10, 31),
  ('christmas',       12,  1, 12, 25)
) as v (slug, sm, sd, em, ed)
join public.seasonal_collections c on c.slug = v.slug;

insert into public.seasonal_collection_windows (collection_id, starts_on, ends_on)
select c.id, v.starts_on::date, v.ends_on::date
from (values
  ('easter',       '2027-03-14', '2027-03-28'),
  ('easter',       '2028-04-02', '2028-04-16'),
  ('easter',       '2029-03-18', '2029-04-01'),
  ('mothers-day',  '2027-04-25', '2027-05-09'),
  ('mothers-day',  '2028-04-30', '2028-05-14'),
  ('mothers-day',  '2029-04-29', '2029-05-13'),
  ('memorial-day', '2027-05-17', '2027-05-31'),
  ('memorial-day', '2028-05-15', '2028-05-29'),
  ('memorial-day', '2029-05-14', '2029-05-28'),
  ('fathers-day',  '2027-06-06', '2027-06-20'),
  ('fathers-day',  '2028-06-04', '2028-06-18'),
  ('fathers-day',  '2029-06-03', '2029-06-17'),
  ('labor-day',    '2027-08-23', '2027-09-06'),
  ('labor-day',    '2028-08-21', '2028-09-04'),
  ('labor-day',    '2029-08-20', '2029-09-03'),
  ('thanksgiving', '2027-11-11', '2027-11-25'),
  ('thanksgiving', '2028-11-09', '2028-11-23'),
  ('thanksgiving', '2029-11-08', '2029-11-22')
) as v (slug, starts_on, ends_on)
join public.seasonal_collections c on c.slug = v.slug;

-- 6. Seed: translations (AC-13) ----------------------------------------------
-- All 9 locales per collection. Wording follows the app's message files
-- ("Trago" in es, "Drink" in pt, "드링크" in ko). US holidays keep a
-- localized or transliterated name so the page reads as the US date it is.

insert into public.seasonal_collection_translations (collection_id, locale, name, description)
select c.id, v.locale, v.name, v.description
from (values
  -- spring
  ('spring', 'en', 'Spring sips', 'Bright, fresh drinks for longer days, with herbs, citrus, and the first fruit of the season.'),
  ('spring', 'es', 'Tragos de primavera', 'Tragos frescos y luminosos para los días más largos, con hierbas, cítricos y la primera fruta de la temporada.'),
  ('spring', 'fr', 'Douceurs de printemps', 'Des boissons fraîches et lumineuses pour les journées qui rallongent, avec herbes, agrumes et premiers fruits de saison.'),
  ('spring', 'pt', 'Drinks de primavera', 'Drinks frescos e luminosos para dias mais longos, com ervas, cítricos e as primeiras frutas da estação.'),
  ('spring', 'ru', 'Весенние напитки', 'Свежие и яркие напитки для долгих дней: травы, цитрусы и первые фрукты сезона.'),
  ('spring', 'hi', 'वसंत की ड्रिंक्स', 'लंबे दिनों के लिए ताज़ा और चटख ड्रिंक्स, जिनमें जड़ी-बूटियाँ, खट्टे फल और मौसम के पहले फल हैं।'),
  ('spring', 'ja', '春のドリンク', '日が長くなる季節にぴったりの、ハーブや柑橘、旬のフルーツを使った爽やかなドリンク。'),
  ('spring', 'ko', '봄 드링크', '길어진 낮에 어울리는, 허브와 시트러스, 제철 첫 과일로 만든 상큼한 드링크.'),
  ('spring', 'zh', '春日饮品', '适合白昼渐长的清新饮品，带着香草、柑橘和当季第一批水果的味道。'),
  -- summer
  ('summer', 'en', 'Summer coolers', 'Cold, easy drinks for hot days, pool parties, and backyard barbecues.'),
  ('summer', 'es', 'Tragos de verano', 'Tragos fríos y fáciles para los días de calor, las fiestas en la piscina y las parrilladas en el jardín.'),
  ('summer', 'fr', 'Fraîcheurs d''été', 'Des boissons froides et faciles pour les jours de chaleur, les fêtes au bord de la piscine et les barbecues.'),
  ('summer', 'pt', 'Drinks de verão', 'Drinks gelados e fáceis para dias quentes, festas na piscina e churrascos.'),
  ('summer', 'ru', 'Летние освежающие напитки', 'Холодные и простые напитки для жарких дней, вечеринок у бассейна и барбекю.'),
  ('summer', 'hi', 'गर्मियों की ठंडी ड्रिंक्स', 'गर्म दिनों, पूल पार्टियों और बारबेक्यू के लिए ठंडी और आसान ड्रिंक्स।'),
  ('summer', 'ja', '夏のクーラー', '暑い日やプールパーティー、バーベキューにぴったりの、冷たくて手軽なドリンク。'),
  ('summer', 'ko', '여름 쿨러', '더운 날, 풀 파티, 바비큐에 어울리는 시원하고 간편한 드링크.'),
  ('summer', 'zh', '夏日清凉饮品', '冰爽易做的饮品，适合炎热天气、泳池派对和烧烤聚会。'),
  -- fall
  ('fall', 'en', 'Fall favorites', 'Cozy drinks with apple, spice, and warmth for crisp autumn evenings.'),
  ('fall', 'es', 'Favoritos de otoño', 'Tragos acogedores con manzana, especias y calidez para las tardes frescas de otoño.'),
  ('fall', 'fr', 'Saveurs d''automne', 'Des boissons réconfortantes à la pomme et aux épices pour les soirées fraîches d''automne.'),
  ('fall', 'pt', 'Favoritos de outono', 'Drinks aconchegantes com maçã, especiarias e calor para as noites frescas de outono.'),
  ('fall', 'ru', 'Осенние фавориты', 'Уютные напитки с яблоком и пряностями для прохладных осенних вечеров.'),
  ('fall', 'hi', 'पतझड़ की पसंदीदा ड्रिंक्स', 'ठंडी शरद शामों के लिए सेब, मसालों और गर्माहट से भरी आरामदायक ड्रिंक्स।'),
  ('fall', 'ja', '秋のおすすめ', '肌寒い秋の夜に、りんごやスパイスで温まるほっとするドリンク。'),
  ('fall', 'ko', '가을 추천 드링크', '쌀쌀한 가을 저녁을 위한 사과와 향신료의 포근한 드링크.'),
  ('fall', 'zh', '秋日精选', '以苹果和香料带来温暖的舒心饮品，适合微凉的秋夜。'),
  -- winter
  ('winter', 'en', 'Winter warmers', 'Rich, warming drinks to sip by the fire on cold winter nights.'),
  ('winter', 'es', 'Tragos para el invierno', 'Tragos intensos y reconfortantes para tomar junto al fuego en las noches frías de invierno.'),
  ('winter', 'fr', 'Boissons d''hiver réconfortantes', 'Des boissons riches et chaleureuses à savourer au coin du feu les soirs d''hiver.'),
  ('winter', 'pt', 'Drinks para aquecer no inverno', 'Drinks encorpados e quentinhos para saborear perto da lareira nas noites frias de inverno.'),
  ('winter', 'ru', 'Согревающие зимние напитки', 'Насыщенные согревающие напитки, чтобы потягивать у камина холодными зимними вечерами.'),
  ('winter', 'hi', 'सर्दियों की गर्माहट भरी ड्रिंक्स', 'सर्द रातों में अलाव के पास धीरे-धीरे पीने के लिए गाढ़ी, गर्माहट भरी ड्रिंक्स।'),
  ('winter', 'ja', '冬のあったかドリンク', '寒い冬の夜、暖炉のそばでゆっくり味わいたい、コク深く体が温まるドリンク。'),
  ('winter', 'ko', '겨울 웜 드링크', '추운 겨울밤 난롯가에서 천천히 즐기는 진하고 따뜻한 드링크.'),
  ('winter', 'zh', '冬日暖饮', '浓郁暖身的饮品，适合寒冷冬夜在炉火旁慢慢品尝。'),
  -- new-years-eve
  ('new-years-eve', 'en', 'New Year''s Eve drinks', 'Sparkling, celebratory drinks to ring in the new year.'),
  ('new-years-eve', 'es', 'Tragos de Nochevieja', 'Tragos espumosos y festivos para recibir el año nuevo.'),
  ('new-years-eve', 'fr', 'Boissons du Nouvel An', 'Des boissons pétillantes et festives pour fêter la nouvelle année.'),
  ('new-years-eve', 'pt', 'Drinks de Réveillon', 'Drinks espumantes e festivos para receber o ano novo.'),
  ('new-years-eve', 'ru', 'Напитки на Новый год', 'Игристые праздничные напитки, чтобы встретить Новый год.'),
  ('new-years-eve', 'hi', 'नए साल की ड्रिंक्स', 'नए साल का स्वागत करने के लिए झागदार, जश्न भरी ड्रिंक्स।'),
  ('new-years-eve', 'ja', '年末年始のドリンク', '新しい年を迎える、きらめく華やかなドリンク。'),
  ('new-years-eve', 'ko', '연말연시 드링크', '새해를 맞이하는, 반짝이고 축제 분위기 가득한 드링크.'),
  ('new-years-eve', 'zh', '跨年饮品', '迎接新年的闪亮气泡饮品，为庆祝助兴。'),
  -- valentines-day
  ('valentines-day', 'en', 'Valentine''s Day drinks', 'Romantic drinks to share with someone special.'),
  ('valentines-day', 'es', 'Tragos de San Valentín', 'Tragos románticos para compartir con alguien especial.'),
  ('valentines-day', 'fr', 'Boissons de la Saint-Valentin', 'Des boissons romantiques à partager avec une personne chère.'),
  ('valentines-day', 'pt', 'Drinks de Dia dos Namorados', 'Drinks românticos para dividir com alguém especial.'),
  ('valentines-day', 'ru', 'Напитки ко Дню святого Валентина', 'Романтичные напитки, которыми хочется поделиться с особенным человеком.'),
  ('valentines-day', 'hi', 'वैलेंटाइन डे की ड्रिंक्स', 'किसी खास के साथ बाँटने के लिए रोमांटिक ड्रिंक्स।'),
  ('valentines-day', 'ja', 'バレンタインのドリンク', '大切な人と分かち合いたい、ロマンチックなドリンク。'),
  ('valentines-day', 'ko', '밸런타인데이 드링크', '특별한 사람과 함께 나누는 로맨틱한 드링크.'),
  ('valentines-day', 'zh', '情人节饮品', '与特别的人一同分享的浪漫饮品。'),
  -- st-patricks-day
  ('st-patricks-day', 'en', 'St. Patrick''s Day drinks', 'Green, Irish inspired drinks for a lively St. Patrick''s Day.'),
  ('st-patricks-day', 'es', 'Tragos de San Patricio', 'Tragos verdes de inspiración irlandesa para un animado Día de San Patricio.'),
  ('st-patricks-day', 'fr', 'Boissons de la Saint-Patrick', 'Des boissons vertes d''inspiration irlandaise pour une Saint-Patrick animée.'),
  ('st-patricks-day', 'pt', 'Drinks de São Patrício', 'Drinks verdes de inspiração irlandesa para um Dia de São Patrício animado.'),
  ('st-patricks-day', 'ru', 'Напитки ко Дню святого Патрика', 'Зелёные напитки в ирландском духе для весёлого Дня святого Патрика.'),
  ('st-patricks-day', 'hi', 'सेंट पैट्रिक डे की ड्रिंक्स', 'जोशीले सेंट पैट्रिक डे के लिए हरी, आयरिश अंदाज़ की ड्रिंक्स।'),
  ('st-patricks-day', 'ja', 'セント・パトリックス・デーのドリンク', 'にぎやかなセント・パトリックス・デーに、アイルランド風の緑のドリンク。'),
  ('st-patricks-day', 'ko', '성 패트릭의 날 드링크', '흥겨운 성 패트릭의 날을 위한 아일랜드풍 초록빛 드링크.'),
  ('st-patricks-day', 'zh', '圣帕特里克节饮品', '为热闹的圣帕特里克节准备的爱尔兰风绿色饮品。'),
  -- easter
  ('easter', 'en', 'Easter drinks', 'Light, cheerful drinks for Easter brunch and spring gatherings.'),
  ('easter', 'es', 'Tragos de Pascua', 'Tragos ligeros y alegres para el brunch de Pascua y las reuniones de primavera.'),
  ('easter', 'fr', 'Boissons de Pâques', 'Des boissons légères et joyeuses pour le brunch de Pâques et les réunions de printemps.'),
  ('easter', 'pt', 'Drinks de Páscoa', 'Drinks leves e alegres para o brunch de Páscoa e os encontros de primavera.'),
  ('easter', 'ru', 'Пасхальные напитки', 'Лёгкие и радостные напитки для пасхального бранча и весенних встреч.'),
  ('easter', 'hi', 'ईस्टर की ड्रिंक्स', 'ईस्टर ब्रंच और वसंत की मुलाक़ातों के लिए हल्की, खुशनुमा ड्रिंक्स।'),
  ('easter', 'ja', 'イースターのドリンク', 'イースターのブランチや春の集まりに、軽やかで明るいドリンク。'),
  ('easter', 'ko', '부활절 드링크', '부활절 브런치와 봄 모임을 위한 가볍고 산뜻한 드링크.'),
  ('easter', 'zh', '复活节饮品', '适合复活节早午餐和春日聚会的轻盈欢快饮品。'),
  -- cinco-de-mayo
  ('cinco-de-mayo', 'en', 'Cinco de Mayo drinks', 'Tequila, lime, and festive drinks to celebrate Cinco de Mayo.'),
  ('cinco-de-mayo', 'es', 'Tragos del Cinco de Mayo', 'Tequila, lima y tragos festivos para celebrar el Cinco de Mayo.'),
  ('cinco-de-mayo', 'fr', 'Boissons du Cinco de Mayo', 'Tequila, citron vert et boissons festives pour célébrer le Cinco de Mayo.'),
  ('cinco-de-mayo', 'pt', 'Drinks do Cinco de Mayo', 'Tequila, limão e drinks festivos para celebrar o Cinco de Mayo.'),
  ('cinco-de-mayo', 'ru', 'Напитки к Синко де Майо', 'Текила, лайм и праздничные напитки, чтобы отметить Синко де Майо.'),
  ('cinco-de-mayo', 'hi', 'सिंको डे मायो की ड्रिंक्स', 'सिंको डे मायो मनाने के लिए टकीला, नींबू और जश्न भरी ड्रिंक्स।'),
  ('cinco-de-mayo', 'ja', 'シンコ・デ・マヨのドリンク', 'テキーラやライムで、シンコ・デ・マヨを祝う華やかなドリンク。'),
  ('cinco-de-mayo', 'ko', '싱코 데 마요 드링크', '테킬라와 라임으로 싱코 데 마요를 기념하는 축제 드링크.'),
  ('cinco-de-mayo', 'zh', '五月五日节饮品', '用龙舌兰和青柠庆祝五月五日节的节日饮品。'),
  -- mothers-day
  ('mothers-day', 'en', 'Mother''s Day drinks', 'Pretty, easygoing drinks to raise a glass to Mom.'),
  ('mothers-day', 'es', 'Tragos para el Día de la Madre', 'Tragos bonitos y sencillos para brindar por mamá.'),
  ('mothers-day', 'fr', 'Boissons pour la fête des mères', 'De jolies boissons faciles pour lever son verre à maman.'),
  ('mothers-day', 'pt', 'Drinks para o Dia das Mães', 'Drinks bonitos e descomplicados para brindar à mamãe.'),
  ('mothers-day', 'ru', 'Напитки ко Дню матери', 'Красивые и простые напитки, чтобы поднять бокал за маму.'),
  ('mothers-day', 'hi', 'मदर्स डे की ड्रिंक्स', 'माँ के नाम जाम उठाने के लिए सुंदर, आसान ड्रिंक्स।'),
  ('mothers-day', 'ja', '母の日のドリンク', 'お母さんに乾杯したい、かわいらしく気軽なドリンク。'),
  ('mothers-day', 'ko', '어머니날 드링크', '엄마를 위해 건배하는 예쁘고 간단한 드링크.'),
  ('mothers-day', 'zh', '母亲节饮品', '为妈妈举杯的漂亮又简单的饮品。'),
  -- memorial-day
  ('memorial-day', 'en', 'Memorial Day drinks', 'Crowd pleasing drinks for the first long weekend of summer.'),
  ('memorial-day', 'es', 'Tragos del Memorial Day', 'Tragos para todos los gustos en el primer fin de semana largo del verano.'),
  ('memorial-day', 'fr', 'Boissons du Memorial Day', 'Des boissons qui plaisent à tous pour le premier long week-end de l''été.'),
  ('memorial-day', 'pt', 'Drinks do Memorial Day', 'Drinks que agradam a todos no primeiro feriado prolongado do verão.'),
  ('memorial-day', 'ru', 'Напитки ко Дню памяти', 'Напитки на любой вкус для первых длинных выходных лета.'),
  ('memorial-day', 'hi', 'मेमोरियल डे की ड्रिंक्स', 'गर्मियों के पहले लंबे वीकेंड के लिए सबको पसंद आने वाली ड्रिंक्स।'),
  ('memorial-day', 'ja', 'メモリアルデーのドリンク', '夏の最初の連休に、みんなが喜ぶドリンク。'),
  ('memorial-day', 'ko', '메모리얼 데이 드링크', '여름 첫 연휴를 위한, 누구나 좋아하는 드링크.'),
  ('memorial-day', 'zh', '阵亡将士纪念日饮品', '夏季第一个长周末里人人都爱的饮品。'),
  -- fathers-day
  ('fathers-day', 'en', 'Father''s Day drinks', 'Classic, bold drinks to toast Dad.'),
  ('fathers-day', 'es', 'Tragos para el Día del Padre', 'Tragos clásicos y con carácter para brindar por papá.'),
  ('fathers-day', 'fr', 'Boissons pour la fête des pères', 'Des boissons classiques et corsées pour trinquer à papa.'),
  ('fathers-day', 'pt', 'Drinks para o Dia dos Pais', 'Drinks clássicos e marcantes para brindar ao papai.'),
  ('fathers-day', 'ru', 'Напитки ко Дню отца', 'Классические напитки с характером, чтобы поднять тост за папу.'),
  ('fathers-day', 'hi', 'फादर्स डे की ड्रिंक्स', 'पापा के नाम जाम उठाने के लिए क्लासिक, दमदार ड्रिंक्स।'),
  ('fathers-day', 'ja', '父の日のドリンク', 'お父さんに乾杯したい、クラシックで力強いドリンク。'),
  ('fathers-day', 'ko', '아버지날 드링크', '아빠를 위해 건배하는 클래식하고 묵직한 드링크.'),
  ('fathers-day', 'zh', '父亲节饮品', '为爸爸举杯的经典浓烈饮品。'),
  -- fourth-of-july
  ('fourth-of-july', 'en', 'Fourth of July drinks', 'Red, white, and blue drinks for cookouts and fireworks.'),
  ('fourth-of-july', 'es', 'Tragos del 4 de Julio', 'Tragos rojos, blancos y azules para parrilladas y fuegos artificiales.'),
  ('fourth-of-july', 'fr', 'Boissons du 4 Juillet', 'Des boissons rouges, blanches et bleues pour les barbecues et les feux d''artifice.'),
  ('fourth-of-july', 'pt', 'Drinks do 4 de Julho', 'Drinks vermelhos, brancos e azuis para churrascos e fogos de artifício.'),
  ('fourth-of-july', 'ru', 'Напитки ко Дню независимости США', 'Красные, белые и синие напитки для барбекю и фейерверков.'),
  ('fourth-of-july', 'hi', 'फोर्थ ऑफ़ जुलाई की ड्रिंक्स', 'बारबेक्यू और आतिशबाज़ी के लिए लाल, सफ़ेद और नीली ड्रिंक्स।'),
  ('fourth-of-july', 'ja', 'アメリカ独立記念日のドリンク', 'バーベキューや花火にぴったりの、赤・白・青のドリンク。'),
  ('fourth-of-july', 'ko', '미국 독립기념일 드링크', '바비큐와 불꽃놀이를 위한 빨강, 하양, 파랑 드링크.'),
  ('fourth-of-july', 'zh', '美国独立日饮品', '适合烧烤和烟花的红、白、蓝三色饮品。'),
  -- labor-day
  ('labor-day', 'en', 'Labor Day drinks', 'Easy drinks to close out summer on its last long weekend.'),
  ('labor-day', 'es', 'Tragos del Labor Day', 'Tragos fáciles para despedir el verano en su último fin de semana largo.'),
  ('labor-day', 'fr', 'Boissons du Labor Day', 'Des boissons faciles pour clore l''été lors de son dernier long week-end.'),
  ('labor-day', 'pt', 'Drinks do Labor Day', 'Drinks fáceis para encerrar o verão no último feriado prolongado.'),
  ('labor-day', 'ru', 'Напитки ко Дню труда в США', 'Простые напитки, чтобы проводить лето в последние длинные выходные.'),
  ('labor-day', 'hi', 'लेबर डे की ड्रिंक्स', 'आख़िरी लंबे वीकेंड पर गर्मियों को विदा करने के लिए आसान ड्रिंक्स।'),
  ('labor-day', 'ja', 'レイバーデーのドリンク', '夏の最後の連休に、夏を締めくくる手軽なドリンク。'),
  ('labor-day', 'ko', '미국 노동절 드링크', '여름의 마지막 연휴에 여름을 마무리하는 간편한 드링크.'),
  ('labor-day', 'zh', '美国劳动节饮品', '在夏天最后一个长周末为夏天收尾的简单饮品。'),
  -- halloween
  ('halloween', 'en', 'Halloween drinks', 'Spooky, dramatic drinks for Halloween parties.'),
  ('halloween', 'es', 'Tragos de Halloween', 'Tragos espeluznantes y llamativos para fiestas de Halloween.'),
  ('halloween', 'fr', 'Boissons d''Halloween', 'Des boissons effrayantes et spectaculaires pour les soirées d''Halloween.'),
  ('halloween', 'pt', 'Drinks de Halloween', 'Drinks assustadores e marcantes para festas de Halloween.'),
  ('halloween', 'ru', 'Напитки на Хэллоуин', 'Жутковатые и эффектные напитки для вечеринок на Хэллоуин.'),
  ('halloween', 'hi', 'हैलोवीन की ड्रिंक्स', 'हैलोवीन पार्टियों के लिए डरावनी, नाटकीय ड्रिंक्स।'),
  ('halloween', 'ja', 'ハロウィンのドリンク', 'ハロウィンパーティーを盛り上げる、ちょっと不気味で印象的なドリンク。'),
  ('halloween', 'ko', '핼러윈 드링크', '핼러윈 파티를 위한 으스스하고 극적인 드링크.'),
  ('halloween', 'zh', '万圣节饮品', '为万圣节派对准备的诡异又吸睛的饮品。'),
  -- thanksgiving
  ('thanksgiving', 'en', 'Thanksgiving drinks', 'Drinks to share around the Thanksgiving table, from before dinner to after dessert.'),
  ('thanksgiving', 'es', 'Tragos de Acción de Gracias', 'Tragos para compartir en la mesa de Acción de Gracias, desde el aperitivo hasta la sobremesa.'),
  ('thanksgiving', 'fr', 'Boissons de Thanksgiving', 'Des boissons à partager autour de la table de Thanksgiving, de l''apéritif au digestif.'),
  ('thanksgiving', 'pt', 'Drinks de Ação de Graças', 'Drinks para compartilhar à mesa de Ação de Graças, do aperitivo ao digestivo.'),
  ('thanksgiving', 'ru', 'Напитки ко Дню благодарения', 'Напитки для праздничного стола в День благодарения, от аперитива до дижестива.'),
  ('thanksgiving', 'hi', 'थैंक्सगिविंग की ड्रिंक्स', 'थैंक्सगिविंग की मेज़ पर साथ पीने के लिए ड्रिंक्स, खाने से पहले से लेकर खाने के बाद तक।'),
  ('thanksgiving', 'ja', '感謝祭のドリンク', '感謝祭の食卓を囲んで楽しむ、食前から食後までのドリンク。'),
  ('thanksgiving', 'ko', '추수감사절 드링크', '추수감사절 식탁에서 함께 나누는, 식전부터 식후까지의 드링크.'),
  ('thanksgiving', 'zh', '感恩节饮品', '围坐感恩节餐桌共享的饮品，从餐前到餐后。'),
  -- christmas
  ('christmas', 'en', 'Christmas drinks', 'Festive drinks for holiday parties, Christmas Eve, and everything in between.'),
  ('christmas', 'es', 'Tragos de Navidad', 'Tragos festivos para las fiestas, la Nochebuena y todo lo que hay entre medias.'),
  ('christmas', 'fr', 'Boissons de Noël', 'Des boissons festives pour les soirées des fêtes, le réveillon de Noël et tous les moments entre les deux.'),
  ('christmas', 'pt', 'Drinks de Natal', 'Drinks festivos para as festas de fim de ano, a véspera de Natal e tudo o que vem entre elas.'),
  ('christmas', 'ru', 'Рождественские напитки', 'Праздничные напитки для вечеринок, сочельника и всего, что между ними.'),
  ('christmas', 'hi', 'क्रिसमस की ड्रिंक्स', 'हॉलिडे पार्टियों, क्रिसमस की पूर्व संध्या और उनके बीच के हर मौके के लिए त्योहारी ड्रिंक्स।'),
  ('christmas', 'ja', 'クリスマスのドリンク', 'ホリデーパーティーやクリスマスイブ、その間のあらゆる場面を彩る華やかなドリンク。'),
  ('christmas', 'ko', '크리스마스 드링크', '홀리데이 파티와 크리스마스이브, 그 사이 모든 순간을 위한 축제 드링크.'),
  ('christmas', 'zh', '圣诞饮品', '为节日派对、平安夜以及其间每个时刻准备的节庆饮品。')
) as v (slug, locale, name, description)
join public.seasonal_collections c on c.slug = v.slug;

notify pgrst, 'reload schema';

commit;
