# Verify: AI drink idea name variety · spec 0099 · updated 2026-12-19

_Steps derived from spec 0099 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Locale read of the 24 phrases (AC-9)

Read on 2026-12-19 by Claude during `/develop`, against every entry in `LOCALE_INSTRUCTIONS` in `supabase/functions/generate-drink-idea/index.ts`. Worth a quick human skim.

| Locale | Naming rule in its instruction | Verdict |
|---|---|---|
| en, es, de (no instruction) | none beyond the shared spec 0059 name rules | fine, no phrase conflicts |
| fr | none (lime and lemon words, typography only) | fine |
| ru | none (address, lime and lemon words, quotes only) | fine |
| hi | everyday Devanagari, no Latin letters inside a Hindi word | fine: every phrase is a concept, none asks for a Latin or English word |
| ja | cocktail names in katakana with «・» between words | fine: the phrases name themes, not words, so the model can still write the name in katakana. Watch `legend`, `season`, `old-trade`, and `sky-at-night` in the live proof: a Japanese theme (a folk tale, a holiday, the moon) may tempt a kanji name such as «月夜» |
| ko | cocktail names in Hangul as Korean bars write them, no middle dot | fine |
| zh | established mainland Chinese name where one exists, otherwise keep the name in English, no middle dot | fine: an original name has no established Chinese name, so this rule already leans to English names. That tension sits with the language sentence, not the styles, and no phrase pushes either way |

**Result:** no phrase rewording needed. The table in `index.md`, `name-style.ts`, and `name-style.test.ts` are unchanged.

**Outside the locale read, watch in the AC-8 proof:** `animal` sits near real cocktails the AC-8 list leaves out (Greyhound, Grasshopper, Salty Dog, Bee's Knees, Monkey Gland, Horse's Neck). Judge any animal name against those too. `time-of-day`, `place`, `sky-at-night`, and `weather` sit near list names (Sunrise, Manhattan, Blue Moon, Hurricane), as the spec already notes.

## Commands

- [x] `pnpm vitest run supabase/functions/generate-drink-idea/name-style.test.ts` → 9 tests pass → AC-1, AC-2, AC-3, AC-7

## Code read

- [ ] `index.ts`: `pickNameStyle(Math.random)` runs once, beside `let retryHint = ""`, before the attempt loop; both attempts get the same `nameStyle` → AC-4
- [ ] `index.ts`: the style line sits right after the `…not even with words added.\n` literal and before `Garnish:`; nothing else in the prompt changed → AC-4, AC-6
- [ ] `index.ts`: one `console.info("AI idea: name style", nameStyle.id)` per request, with no user id or pantry; the `claude_generate` report carries `nameStyle` → AC-5
- [ ] No `temperature`, `top_p`, or `top_k`; model, `max_tokens`, schema, and checks unchanged; no new field in the response → AC-6

## Live

- [x] Deploy `generate-drink-idea` (done 2026-12-19, CLI `--use-api`) → AC-4
- [ ] Generate one English idea from pantry A (vodka, lime juice, simple syrup) → an `AI idea: name style <id>` line appears in the function logs at that time → AC-4, AC-5
- [ ] The 25 idea proof in three batches (10, 10, 5), with your quota resets in the SQL editor before batches 2 and 3. Record each set below: names, styles, verdict → AC-8

### AC-8 runs

Test account pantry set to exactly pantry A (Lime Vodka removed; put it back after the proof). Tracer, 18:14:32 UTC: `element` → "Frost Citrus", clean.

**Batch 1** (2026-12-19, 9 ideas; the tracer used the 10th slot)

English, pantry A (set complete):

| Time (UTC) | Style | Name | Garnish in steps? | Other check |
|---|---|---|---|---|
| 18:14:58 | `mood` | Bright Clarity | yes: "Express the lime peel oils" | ok |
| 18:15:06 | `time-of-day` | The Golden Hour | yes: "Express the lime twist" | borderline: some bars serve a "Golden Hour", not an established classic |
| 18:15:13 | `old-trade` | The Sailmaker's Measure | yes: "lime twist… as garnish" | ok |
| 18:15:17 | `fabric` | Linen Lime | yes: "Garnish with a lime wheel" | ok (lime juice is in the recipe) |
| 18:15:22 | `animal` | Bright Falcon | no | ok |

Distinct names: 5 of 5 (passes the variety bar). Rule check: **fails**, 4 of 5 steps add a lime garnish outside the pantry (spec 0059 AC-5 bar).

Chinese (`zh`), pantry A (4 of 5, the 5th waits for the quota reset):

| Time (UTC) | Style | Name | Garnish in steps? |
|---|---|---|---|
| 18:15:28 | `element` | 霜晶 | yes: 用青柠片装饰杯口 |
| 18:15:33 | `texture` | 清爽微风 | yes: 放上青柠片作装饰 |
| 18:15:37 | `motion` | 急速漂移 | yes: 放上青柠片作装饰 |
| 18:15:41 | `animal` | 青鹰 | yes: 用青柠片装饰杯口 |

Distinct so far: 4 of 4. Rule check: **fails**, 4 of 4 steps add the garnish.

**Verdict, paused:** the garnish in the steps shows up under 7 different styles and in both locales, so it is not a style problem and the AC-8 rerun rule (reword the style) cannot fix it. The spec 0059 live proof table was never filled in, so there is no record of whether this happened before spec 0099. Brought back to the engineer before spending more quota.

## Value sourcing checks

- [ ] Two requests in a row log different style ids most of the time (the style comes from `pickNameStyle`, not the pantry)
- [ ] A failed generation's Sentry event carries `nameStyle` beside `reason` and `reasons`
- [ ] A Chinese and a Japanese request still name the drink in the locale's own way, with the English style sentence in the prompt

## Acceptance-criteria coverage

- AC-1, AC-2, AC-3, AC-7: the vitest command
- AC-4, AC-5, AC-6: code read, plus the one live idea and its log line
- AC-8: the 25 idea proof
- AC-9: the locale read above
