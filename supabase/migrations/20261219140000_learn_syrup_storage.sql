-- Learn syrup storage (spec 0098 build plan task 5, AC-6, AC-7).
--
-- Extends "Simple Syrup and Other Bar Syrups, Explained" so it gives a
-- refrigerated storage time for every kind and type the syrup tracker knows,
-- adds short orgeat and shrub sections, and ends the storage section with a
-- "How long each keeps" list. The body is the text the engineer approved on
-- 2026-12-19 (docs/specs/0098-more-syrup-kinds-learn-coverage/article-draft.md);
-- each changed claim and its source is in that spec's rationale.md, "Article
-- change log". The summary is updated too. Title, category, status, and
-- published_at are untouched; the set_updated_at trigger bumps updated_at.
--
-- Guarded: inside one transaction, the update runs only if the live body is
-- still the spec 0033 text (md5 below). Otherwise it raises and changes
-- nothing, so an edit made in the admin Learn tab is never overwritten. A
-- second run raises too, because the md5 is then the new one.
--
-- Twin: packages/shared/src/homemadeSyrupArticle.test.ts reads this file and
-- checks each "How long each keeps" line against SYRUP_KINDS.
--
-- Paste safe: the SQL editor on Windows turns pasted newlines into CRLF, so
-- the body is wrapped in replace(..., chr(13), '') to store LF only.
--
-- Applied by hand in the dashboard SQL editor. Rollback:
-- supabase/rollbacks/20261219140000_learn_syrup_storage_down.sql.
-- Check after apply:
--   select md5(body_markdown) from public.learn_articles
--   where id = '73be1b10-c078-414f-a12f-1c18da1e8346';
-- Previous md5: b562ed3205d4f7f2c1e01ae9855cb0f6
-- Expected md5: 258b6de1ec8e5da4105cd55a3ed59734

begin;

do $guard$
begin
  if (select md5(body_markdown) from public.learn_articles
      where id = '73be1b10-c078-414f-a12f-1c18da1e8346') is distinct from 'b562ed3205d4f7f2c1e01ae9855cb0f6' then
    raise exception 'learn syrup storage: the article body is not the spec 0033 text, so nothing was changed';
  end if;
end;
$guard$;

update public.learn_articles
set body_markdown = replace($learn$## The Foundation of Every Great Cocktail

Simple syrup is perhaps the most essential ingredient in any home bar. It's straightforward to make and easy to control, which makes it an ideal foundation for consistent, delicious cocktails.

### Making Simple Syrup at Home

True to its name, simple syrup couldn't be easier. The basic formula is equal parts sugar and water (recipes use both weight and volume). Here's how to make it:

1. Combine one cup of sugar with one cup of water in a saucepan
2. Heat over medium until the sugar dissolves completely
3. Remove from heat and let cool to room temperature
4. Pour into a clean bottle, seal it, and refrigerate

That's it. The heat simply speeds up dissolving; you can also make it cold by stirring sugar into room-temperature water until it dissolves, though warm preparation is faster.

### Regular vs. Rich Simple Syrup

The ratio above creates **regular simple syrup** (1:1), which is lighter and less viscous. Many bartenders prefer **rich simple syrup** (2:1, or two parts sugar to one part water), which has a heavier mouthfeel and delivers more sweetness per ounce, so you'll need a little less of it.

For home use, try both and see which you prefer. Rich syrup pairs well with spirit-forward drinks like Old Fashioneds, while regular syrup works nicely in lighter, citrus-forward cocktails.

### Flavored Syrups Worth Making

**Demerara Syrup** uses demerara sugar instead of white sugar, creating a richer, slightly molasses-tinged sweetness. Make it exactly like regular simple syrup but with demerara sugar. It's particularly good in tiki drinks, rum cocktails, and anything with spice.

**Honey Syrup** combines one part honey with one part water (warm it gently to mix more easily). This syrup brings floral notes and a different mouthfeel than sugar-based options. It's a natural fit for sours and warm drinks like the Hot Toddy. Some bartenders prefer a **rich honey syrup**, two or three parts honey to one part water, which is thicker and keeps a little longer. Honey syrup doesn't keep as long as sugar syrup, so make small batches.

**Grenadine** is the pomegranate-based syrup you've likely seen in Shirley Temples. Store-bought versions often contain artificial ingredients, but homemade grenadine is simple: warm pomegranate juice gently with sugar just until the sugar dissolves, without letting it simmer, then cool, strain, and bottle it. Recipes vary from equal parts sugar and juice to two parts sugar per part juice, by volume. It adds tartness and beautiful color to drinks like the Tequila Sunrise.

**Orgeat** is an almond syrup, often scented with orange flower water. It gives the Mai Tai its nutty, floral sweetness and turns up in plenty of other tiki drinks. Homemade orgeat is made from almonds, water, and sugar, and it is more perishable than plain syrup, so keep it cold and use it up.

### Shrubs

A **shrub** is a drinking vinegar: fruit, sugar, and vinegar, left to meld and then strained. The vinegar gives a bright, tart edge that works in highballs, sours, and alcohol-free drinks alike. The vinegar helps a shrub keep longer than a fruit syrup, but fruit shrubs are not tested for acidity, so keep yours in the fridge and treat it like any other homemade syrup.

### Beyond the Basics

Once you're comfortable with simple syrup, experiment with infusions. Steep ginger slices, cinnamon sticks, fresh herbs, or citrus peels in warm simple syrup, then strain before using, and store infused syrups in the fridge too. These flavored syrups elevate cocktails without requiring complicated recipes.

The beauty of making your own syrups is control and freshness. You know exactly what's in them, you can adjust sweetness to taste, and they cost very little to produce. Keep a bottle of regular simple syrup and one specialty syrup in your fridge, and you'll be prepared for nearly any cocktail.

Start simple, taste as you go, and don't be afraid to adjust ratios based on your preferences. That's what makes you a better bartender.

### Storage and Shelf Life

Keep every homemade syrup in the refrigerator in a clean, tightly sealed bottle. Rich 2:1 syrup keeps longer than regular 1:1 syrup, because the extra sugar makes it harder for microbes to grow. Syrups made with fruit, herbs, honey, or nuts keep for less time than plain sugar syrup. Writing the date on the bottle helps you keep track.

Some bartenders add a small splash of high-proof vodka to help syrup keep longer, but that doesn't replace refrigeration. If you notice any cloudiness, mold, fizzing, a slimy texture, or a sour or off smell, discard it and make a fresh batch. Sugar crystals on their own are not a sign of spoilage. The ingredients are cheap and homemade syrup is so easy that there's no reason to take chances.

These times are guidelines for refrigerated syrup in a clean, sealed bottle, not tested safety limits. When in doubt, make a fresh batch.

#### How long each keeps

- **Simple syrup (1:1)**: about a month
- **Rich simple syrup (2:1)**: up to about six months
- **Grenadine**: about a week
- **Honey syrup (1:1)**: about two weeks
- **Rich honey syrup (2:1 or 3:1)**: about four weeks
- **Orgeat**: about two weeks
- **Infused or flavored syrups**: about a week
- **Shrubs**: about four weeks$learn$, chr(13), ''),
  summary = 'How to make simple, rich, and honey syrups at home, plus grenadine, orgeat, and shrubs, and how long each one keeps in the fridge.'
where id = '73be1b10-c078-414f-a12f-1c18da1e8346';

commit;
