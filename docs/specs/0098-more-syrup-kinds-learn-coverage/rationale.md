# 0098. More syrup kinds and Learn coverage: rationale

## Context

The homemade syrup tracker (spec 0082) shipped with five kinds: simple (1:1 and rich), grenadine, honey, orgeat, and flavored. Two gaps were left on purpose, for lack of sourced windows. Rich honey syrup is common (Difford's Guide recommends 3:1), but the tracker treats every honey syrup as 1:1 and warns at 14 days. Shrubs are vinegar based and keep very differently from sugar syrups, so they fit none of the five kinds. The catalog already has a "Rich Honey Syrup (2:1 Honey-To-Water Ratio)" row and a "Mixed Berry Shrub" row, both untagged.

The Learn article "Simple Syrup and Other Bar Syrups, Explained" was fact checked in spec 0033 and is now the trusted text (live md5 `b562ed3205d4f7f2c1e01ae9855cb0f6`, checked 2026-12-19). It gives storage times for simple syrup and grenadine only. It describes honey syrup with no storage time, never mentions orgeat, and tells you to refrigerate infused syrups without saying for how long. So the tracker shows windows the article doesn't support, and the article is where people go to check them.

A live catalog check also found syrups the 0082 seed missed: Cinnamon Syrup, Peach Syrup, and Turbinado Or Demerara Syrup. Shelf life numbers are food safety claims. The project holds them to a sourcing standard (spec 0082 AC-14: a source may shorten a window, and only you can approve a longer one). The tracker is opt in, the windows live in code with a SQL twin, and older mobile builds stay in the wild.

The workspace spans the whole repo: a Supabase migration and two data migrations, `packages/shared`, `apps/web`, and `apps/mobile`.

## Options considered

### Option 1: Extend the curated kinds in place (chosen)

Add rich as a second honey variant and shrub as a sixth kind in `SYRUP_KINDS` and its SQL twin. Make the editor's Type choice data driven. Extend the one existing article through a guarded migration, and link to it from the editor.

**Pros**:
- It reuses everything 0082 built: the variant column, the trigger, the admin select, the analytics.
- Rich honey works exactly like rich simple syrup, so there's nothing new to learn.
- One article stays the single place that explains storage.

**Cons**:
- The rich rule in the trigger now lists two kinds, which is one more twin to pin.
- Article and constant agree through a test on the migration file, so a later admin edit to the live article isn't caught.

### Option 2: Separate kinds for each new syrup

Add `rich_honey` and `shrub` as kinds, so no variant logic changes.

**Pros**:
- No editor change and no trigger change beyond the check list.
- Each kind has exactly one window.

**Cons**:
- "Honey" splits across two kinds in analytics, the admin select, and the article.
- If someone tags the "Rich Honey Syrup" row as plain honey, the editor gives no way to pick rich. Simple syrup already uses variants, so the model becomes inconsistent.

### Option 3: A separate storage article

Leave the fact checked article alone, apart from a link, and publish a new "How Long Homemade Syrups Keep" article.

**Pros**:
- The checked text isn't touched.
- A focused page is easier to link to.

**Cons**:
- Two articles to fact check and keep in step with `SYRUP_KINDS`, and the old one still names honey syrup with no storage time.
- A new article starts as a draft and needs the full review and publish path.

## Rationale

Option 1 wins because the hard parts already exist. Spec 0082 built the variant column, the trigger, and the type picker for exactly this shape of problem, and rich honey is the same problem as rich simple syrup. Making the picker depend on `syrupVariantsFor` removes the one hardcoded `kind === "simple"` on each app, so a future variant needs only a constant and trigger change. Shrub really is a different thing (vinegar, not just sugar), so it earns its own kind rather than hiding in `flavored`'s 7 days.

The windows were sourced in design, not left to the build. In 0082, deferring the sources meant honey was cut from 30 days to 14 in the middle of the build. Both new windows (28 days) sit at the cautious end of every source found. The reason is the same as before: a reminder people trust is worth more than one that's slightly more convenient.

Extending the existing article keeps one source of truth for readers. The md5 guard and the review stop carry over the 0033 discipline: no unreviewed food safety text, and no silent overwrite of an edit made in the admin Learn tab. Cordials were left out because most catalog cordials are bought and homemade recipes vary too much for one window. Oleo saccharum and falernum were left out to keep this slice small.

Choices made while writing (each with the runner up):
- **Honey's rich label is "Rich 2:1 or 3:1"**, because Difford's recommends 3:1 and less water only lengthens shelf life, so 28 days stays safe for both. Runner up: reuse "Rich 2:1", which would mislead 3:1 makers.
- **A new `syrup_storage_link_opened` event**, so you can see whether the link is used. Runner up: no event, which would leave the link unmeasured.
- **The article guard raises an error instead of skipping**, so a mismatch is loud in the SQL editor. Runner up: a silent no op, which could look like success.
- **The seed never overwrites an existing kind**, so an admin's manual tag wins. Runner up: overwrite to the proposal, which could undo a deliberate admin call.

## Window sources

Checked 2026-12-19 by a design time web check. No USDA, NCHFP, or university extension source gives a day count for either syrup. Treat both as guidelines for refrigerated syrup in a clean, sealed bottle, not tested limits.

- `honey` **rich 28 days** (2:1 or 3:1). Amoretti, "How to Store Flavored Syrups" (amoretti.com, page dated 2026, commercial syrup maker): rich 2:1 "4 weeks", 1:1 "2 weeks". This matches the existing 14 day `honey` standard. Difford's Guide, "Honey & honey syrup" (diffordsguide.com/g/1109, 2019): refrigerate it, it recommends 3:1, and says to "only mix enough syrup to last a few days", with no figure. The six month figures for rich syrup (Tasting Table 2024, Tales of the Cocktail 2016) are about cane sugar syrup, not honey, so they don't support a longer honey window. 28 days is the lowest figure named and sits inside every source.
- `shrub` **28 days**. Ask Extension, "Canning Shrubs Safely? (Berries)" (ask.extension.org, FAQ 924636, 2026) quotes the North Central Region Food Safety Extension Network newsletter (May/June 2025): a fruit shrub "is recommended to be used within 4-6 weeks." 28 days is its low end. Ask Extension FAQ 847711 (2023): "keeps for a long time in the refrigerator", with no figure. Tales of the Cocktail (2016) says shrubs "won't rot or spoil", but that's not a food safety source. A UC Extension "a year" figure was reported secondhand and couldn't be checked. Fruit shrubs have no tested acidity, so the cautious end is right.
- Spoilage signs named across sources: cloudiness, mold, a slimy texture, a sour or fermented smell, and fizzing. Crystals alone are not spoilage (Amoretti).
- Demerara or turbinado syrup: no source compared it with white sugar syrup. It is tagged `simple`, and its Type choice gives the 1:1 or rich window, which is what the article already implies ("Make it exactly like regular simple syrup").

## Catalog inventory (live, 2026-12-19)

Untagged rows relevant to this spec, with recipe counts:
- New kinds: Rich Honey Syrup (2:1 Honey-To-Water Ratio) 1, Mixed Berry Shrub 1.
- Missed by the 0082 seed: Cinnamon Syrup 1, Peach Syrup 1, Turbinado Or Demerara Syrup 1.
- Out of scope: Elderflower Cordial 4, Raspberry Cordial 1, Blackcurrant Cordial 1, Smoked Portobello Mushroom Cordial 1, Belvoir Raspberry-And-Rose Cordial 1 (branded), Oleo Saccharum 2, Velvet Falernum 2 (liqueur), Falernum 1.
- Not syrups despite the name: Pierre Ferrand Dry Curaçao Or Rhum Clément Créole Shrubb (a liqueur).
- Junk measure rows: Spoonful Orgeat Syrup (approximately ⅙ Oz If Using A Teaspoon), Spoonful Calvados Gum Syrup (approximately ⅙ Oz If Using A Teaspoon).
- For you to decide at the seed stop: Rosemary-Infused Maple Syrup, Fresh Pressed Ginger Juice (mixed With An Equal Part Of Sugar).

## Article change log

Drafted 2026-12-19 at build step 5 (AC-7), approved as written by the engineer the same day. The draft body is in [article-draft.md](article-draft.md). One line per changed claim, with its source.

- **Summary** now names honey syrup, grenadine, orgeat, and shrubs, and says the article gives keeping times (AC-6). No factual claim.
- **Order**: "Storage and Shelf Life" moves to the end, so it can close with the "How long each keeps" list after every syrup has been introduced (AC-6). No factual claim changes by the move.
- **Storage, opening**: "Keep every homemade syrup in the refrigerator" (was "simple syrup"). Source: Ask Extension FAQ 909161 (refrigeration is the only guidance), spec 0082 *Window sources*.
- **Storage, 1:1 and 2:1 figures** move from the paragraph into the list, wording unchanged ("about a month", "up to about six months"). Source: spec 0033 fact check, unchanged.
- **Storage**: "Syrups made with fruit, herbs, honey, or nuts keep for less time than plain sugar syrup." Source: the windows themselves (orgeat and honey 14, flavored 7, against simple 30), from PUNCH "Orgeat", Amoretti, and Tasting Table 2024.
- **Spoilage signs** add "a slimy texture" and "a sour" smell, and "Sugar crystals on their own are not a sign of spoilage." Source: *Window sources*, spoilage signs (Amoretti on crystals).
- **Guideline line**: "These times are guidelines for refrigerated syrup in a clean, sealed bottle, not tested safety limits." Source: *Window sources*, opening note (no USDA, NCHFP, or extension day counts exist).
- **Honey syrup**: rich honey, "two or three parts honey to one part water", keeps longer. Source: Amoretti (rich 2:1, 4 weeks) and Difford's Guide g/1109 (recommends 3:1).
- **Honey syrup**: "doesn't keep as long as sugar syrup, so make small batches." Source: Difford's Guide g/1109 ("only mix enough syrup to last a few days"), Amoretti (1:1, 2 weeks).
- **Grenadine**: "Keep it in the fridge and use it within about a week" moves into the list as "about a week". Source: spec 0033 fact check, unchanged.
- **Orgeat** (new section): an almond syrup, the Mai Tai's sweetener, "more perishable than plain syrup". Source: PUNCH "Orgeat" (Eamon Rockey), "up to 2 weeks" refrigerated.
- **Shrubs** (new section): fruit, sugar, and vinegar; "fruit shrubs are not tested for acidity", so refrigerate. Source: Ask Extension FAQ 924636 quoting the NCR Food Safety Extension Network (2025).
- **List, honey 1:1 "about two weeks"** = `honey.standard` 14. Amoretti, 2 weeks.
- **List, rich honey "about four weeks"** = `honey.rich` 28. Amoretti, 4 weeks.
- **List, orgeat "about two weeks"** = `orgeat.standard` 14. PUNCH.
- **List, infused or flavored "about a week"** = `flavored.standard` 7. Tasting Table 2024 (freshest the first week).
- **List, shrubs "about four weeks"** = `shrub.standard` 28. Ask Extension FAQ 924636, low end of 4 to 6 weeks.
