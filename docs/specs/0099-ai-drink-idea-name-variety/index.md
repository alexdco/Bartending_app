# 0099. A random naming style for each AI drink idea

**Date**: 2026-12-19
**Status**: In Progress

_Decision history (context, options, rationale): [rationale.md](rationale.md)._

## Summary

Today the same pantry gets the same AI drink idea name on every request, even though the model already runs at its most random setting. This spec has the server pick one of 24 reviewed naming styles at random for each request (a place, a season, a color, a sound, and so on) and add one sentence to the prompt asking for a name in that style. The sentence shapes only the name, never the drink, and every name rule from spec 0059 still applies. Nothing is stored, the apps do not change, and the cost per idea barely moves.

## Requirements

**User stories**:
- As a home bartender, I want a fresh name when I ask for another idea from the same pantry, so the feature feels alive instead of stuck.
- As a home bartender, I want the drink itself to stay as good as it is now, so a new name never comes with a worse recipe.

**Acceptance criteria**:
- **AC-1**: A new pure module `supabase/functions/generate-drink-idea/name-style.ts` exports `NAME_STYLES`, a readonly list of exactly the 24 entries in *Naming styles* below, in that order. Each entry is `{ id, phrase }`. Ids are unique kebab case strings. The module has no `npm:` or `jsr:` imports, so the root vitest can run it, the same rule as `idea-checks.ts` (spec 0059 AC-10).
- **AC-2**: `pickNameStyle(random: () => number)` returns `NAME_STYLES[Math.floor(random() * NAME_STYLES.length)]`, clamped to the last entry when `random()` returns 1 or more and to the first when it returns a negative number or `NaN`. The function passes `Math.random` in production. Tests pass a fixed function.
- **AC-3**: `nameStylePromptLine(style)` returns exactly: `For this idea only, draw the name from ${style.phrase}. This shapes the name only: do not change the ingredients, amounts, method, or steps to fit it, and every name rule above still applies, so the name is never a real cocktail's name.` The line is in English for every locale. The existing language sentence already makes the model write the name in the requested language.
- **AC-4**: Each request picks one style with `pickNameStyle(Math.random)`, placed beside `let retryHint = ""` before the attempt loop. `generateWithClaude` takes it as a new 9th parameter, `nameStyle: NameStyle`. In the prompt string, `${nameStylePromptLine(nameStyle)}\n` goes right after the literal that ends `…not even with words added.\n` and before the one that starts `Garnish:`. The prompt is otherwise unchanged. The retry after a failed attempt uses the same style as the first attempt.
- **AC-5**: Every request logs one line, `console.info("AI idea: name style", nameStyle.id)`, after the style is picked. It carries no user id and no pantry. When a generation fails, the Sentry report from the `claude_generate` stage also carries `nameStyle` (the style id) in its flat context object, beside `reason` and `reasons`. This includes an early break on a non retryable API error, since that goes through the same `reportError`. A successful response is unchanged: no new field, so `GeneratedDrinkIdea` in `packages/shared` and both apps stay as they are. `index.ts` runs on Deno and the root vitest does not run it, so AC-4 and AC-5 are verified by reading the code and by the AC-8 log lines.
- **AC-6**: Nothing else changes. That covers the model (`claude-haiku-4-5-20251001`), `max_tokens` (1536), the output schema, the spec 0059 name, garnish, and pantry checks, the retry hints, quota reservation and release, and the absence of a `temperature`, `top_p`, or `top_k` parameter. No style is stored anywhere. The AC-5 log line is the only new log.
- **AC-7**: Tests beside the module (`name-style.test.ts`) cover: the list has 24 entries with unique ids and non empty phrases; `pickNameStyle` with `() => 0` gives the first entry, with `() => 0.9999` the last, with `() => 1` the last, and with `() => -1` and `() => NaN` the first (the clamps); the prompt line contains the phrase, the words "shapes the name only", and "real cocktail's name"; and no phrase contains any word from a guard list of ingredient and drink words. The guard list is: lime, limes, lemon, lemons, orange, oranges, mint, cherry, cherries, apple, apples, berry, berries, coconut, cocoa, soda, tonic, cola, gin, vodka, rum, whiskey, tequila, brandy, wine, beer, bitters, syrup, juice, sugar, honey, coffee, cream, martini, margarita, mojito, daiquiri, spritz, mule, negroni, sour, fizz, julep, highball. Matching lowercases the phrase, splits it on every character outside `a` to `z`, and compares whole tokens, so "peppermint" does not match "mint". The phrases are English only (AC-3), so ASCII tokens are enough.
- **AC-8**: Live proof. You generate 25 live ideas from the test account against the deployed function. In English, there are 5 requests each from the spec 0059 pantries A (vodka, lime juice, simple syrup), B (gin, lemon juice, sugar), and C (white rum, mint, lime juice). In Chinese (`zh`) and Japanese (`ja`), there are 5 requests each from pantry A. They run in three batches (10, 10, 5). Before the second and third batches, you reset the test account's row for today in `public.ai_generation_quota` in the Supabase SQL editor (run by you, not through MCP). The test account is signed in, so the IP quota row does not apply. The style of each idea comes from the AC-5 log line in the function's logs, matched by time.
  - **Distinct names**: two names are the same when they are equal after trimming and ignoring case, compared as the card shows them (after locale typography). Any other difference, an added word included, makes them distinct.
  - **Pass**: each set of 5 holds at least 4 distinct names. Across all 25, there are zero names that mention an ingredient, mixer, or spirit the recipe lacks, and zero steps that add an ingredient or garnish outside the pantry and staples (the spec 0059 bar). There are zero established cocktail names. A name counts as established when it is, or contains, a real cocktail's name. That always includes this list: Sunrise, Manhattan, Cosmopolitan, Bronx, Long Island, Blue Moon, Moscow Mule, Singapore Sling, Sidecar, Zombie, Paradise, Northern Lights, Hurricane, Aviation, Last Word, Corpse Reviver, Dark and Stormy, Painkiller, Bramble, Gimlet, Paloma, Caipirinha, plus the 0059 list (Margarita, Mojito, Martini, Daiquiri, Gin and Tonic). Within each set, the drinks stay in the same drink family (for example all sours) with no rule violations.
  - **Reruns**: a failing set may run again at most twice, and every run is recorded in `verify.md` (names, styles, verdict). If the failing set drew a repeated style, it failed by chance, so rerun it unchanged. If a style produced a rule violation or a clumsy name, reword or replace that style first (update the table below and the test), then rerun. If a set still fails after two reruns, stop and bring it back to you.
- **AC-9**: Before the live proof, you read all 24 phrases against every locale instruction in `LOCALE_INSTRUCTIONS` (for example Japanese katakana cocktail names, Chinese established names or English, and Korean Hangul names). Reword any phrase that pushes a locale against its own naming rule, and record the review in `verify.md`. The live proof sees at most 5 of the 24 styles in each of `zh` and `ja`, and none in the other six locales, so this read is the main check that the styles suit every locale.

### Naming styles

The 24 entries, in order. The phrase is the text after "draw the name from".

| # | id | phrase |
|---|---|---|
| 1 | `place` | a real or imagined place, such as a coast, a city street, or a mountain pass |
| 2 | `time-of-day` | a time of day, such as dawn, a long lunch, or the last hour before closing |
| 3 | `season` | a season, a month, or a holiday of the year |
| 4 | `weather` | the weather or the sky |
| 5 | `color` | a color or a shade |
| 6 | `texture` | a texture or a feeling, such as silk, a cool breeze, or warm sand |
| 7 | `mood` | a mood or an emotion |
| 8 | `motion` | movement or speed, such as a drift, a sprint, or a slow turn |
| 9 | `sound` | a sound or a kind of music |
| 10 | `legend` | a myth, a legend, or a folk tale |
| 11 | `landscape` | a landscape, such as a meadow, a forest, a desert, or a canyon |
| 12 | `animal` | an animal |
| 13 | `sky-at-night` | the moon, the stars, or the planets |
| 14 | `water` | the sea, a river, a lake, or rain |
| 15 | `journey` | a journey or a way of travelling, such as a night train or a sailboat |
| 16 | `old-trade` | an old craft or trade, such as a tailor, a sailor, or a mapmaker |
| 17 | `light` | light or shadow |
| 18 | `stone` | a stone, a metal, or a gem |
| 19 | `dance` | a dance |
| 20 | `occasion` | an occasion, such as a celebration, a quiet evening, or a long weekend |
| 21 | `memory` | a childhood memory or a game |
| 22 | `building` | a building or a room, such as a porch, a library, or a lighthouse |
| 23 | `fabric` | a fabric or a garment |
| 24 | `element` | fire, smoke, frost, or another element of nature |

Every phrase works for mocktails and alcoholic drinks alike. None names an ingredient, a spirit, or a cocktail. The model writes the name itself in the requested language, so the phrases carry no locale specific wording.

## Decision

**Chosen option**: Option 1: a random naming style per request, picked by the server.

The function picks one of 24 reviewed naming styles at random for each request and adds one sentence asking for a name in that style, shaping only the name.

**Implementation skills**: `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Feature design

**Data model sketch**: no database change. No style is stored. A style lives only for the length of one request.

**API surface**: unchanged. `POST /functions/v1/generate-drink-idea` keeps its inputs (`locale`, `mocktailsOnly`), outputs, auth, and errors (401, 422, 429, 502, 503).

**Module surface** (`name-style.ts`, pure):
| Export | Type | Notes |
|---|---|---|
| `NameStyle` | `{ readonly id: string; readonly phrase: string }` | |
| `NAME_STYLES` | `readonly NameStyle[]` | the 24 entries, in table order |
| `pickNameStyle` | `(random: () => number) => NameStyle` | AC-2, uses `NAME_STYLES.length` |
| `nameStylePromptLine` | `(style: NameStyle) => string` | AC-3 |

**Value sourcing**:
| Action | Value produced / displayed | Source |
|---|---|---|
| Generate an idea | the chosen style | `pickNameStyle(Math.random)`, once per request, before the attempt loop |
| Generate an idea | the style sentence in the prompt | `nameStylePromptLine(style)`, from the style's `phrase` |
| Retry after a failed attempt | the style | the same value the first attempt used (AC-4) |
| Generate an idea | the style log line | the chosen style's `id`, logged with `console.info` (AC-5) |
| Failure report | `nameStyle` in Sentry context | the chosen style's `id` |
| Generate an idea | the name, in the requested language | the model, under the existing language sentence and spec 0059 rules |
| Live proof | the style of each idea | the AC-5 log line in the function logs, matched by time |
| Live proof | distinct names per set | counted by you from the 5 responses, under the AC-8 definition |
| Live proof | established cocktail names | the AC-8 list plus your judgement for any other real cocktail |
| Quota reset | the row to reset | the test account's row for today in `public.ai_generation_quota` |

**Key invariants**:
- The style sentence never weakens a spec 0059 rule. It comes after them and says they still apply. The server side name check (`name_source_names` against the recipe) is untouched, so a style that tempts a false ingredient name still gets rejected and retried.
- The style changes the name only. No change to the schema, the checks, or the response.
- No sampling parameter is sent. Haiku 5.5 rejects non default values, and API version `2026-10-21` rejects them on every model, so adding one would break feature 134.

**Security model**: unchanged. The style comes from a fixed list on the server. Nothing from the client reaches it. No new PII, no new stored data, no new secret.

**Configuration required**: none.

**Critical test scenarios**:
- Happy path: a fixed `random` picks a known style, and the prompt line holds its phrase, verifies **AC-2**, **AC-3**
- Boundary: `random` returning 0, 0.9999, 1, -1, and `NaN` gives the first, last, last, first, and first styles, verifies **AC-2**
- List hygiene: 24 unique ids, non empty phrases, and no guard list token in any phrase, verifies **AC-1**, **AC-7**
- Locale fit: every phrase read against every locale instruction, verifies **AC-9**
- Live: 5 repeats per pantry give at least 4 distinct names, with zero spec 0059 misses and zero established names, verifies **AC-8**
- Wiring: by reading the code, one style per request, passed unchanged to both attempts, logged once, and added to the failure context, verifies **AC-4**, **AC-5**

## Build plan

Tracer Bullet: the thin thread is one live request carrying a style end to end. It is then thickened with the full list, the failure context, and the proof.

1. `name-style.ts` with the `NameStyle` type, the 24 styles, `pickNameStyle`, and `nameStylePromptLine`, plus `name-style.test.ts`, satisfies **AC-1**, **AC-2**, **AC-3**, **AC-7**
2. Wire it into `index.ts`: pick the style beside `let retryHint = ""`, log it, pass it as the 9th parameter of `generateWithClaude`, insert the line after the `Name:` literal, and add `nameStyle` to the `claude_generate` failure report. Update the header comment to name spec 0099. Satisfies **AC-4**, **AC-5**, **AC-6**
3. Deploy `generate-drink-idea`. Generate one English idea from pantry A and confirm its style log line appears in the function logs, proving the thread end to end. Satisfies **AC-4**, **AC-5**
4. The locale read of all 24 phrases, with any rewording applied to the table, the module, and the test. Satisfies **AC-9**
5. Live proof: the 25 ideas in three batches, with your two quota resets. Record names, styles, and the verdict per set in `verify.md`, and follow the AC-8 rerun rules. Satisfies **AC-8**

## Consequences

**Positive**:
- Repeat requests get different names with no table, no RLS, and no stored user text.
- Works the same on Haiku 4.5 and Haiku 5.5, so feature 134 does not undo it.
- The prompt gains about 40 input tokens. Output, quota, and cost limits stay as they are.

**Negative / tradeoffs**:
- Randomness without memory can still repeat a style. About 4% of sets of 5 will draw only 3 distinct styles by chance, and the model can also give the same name under two different styles. The proof bar (4 of 5) accepts that variety is likely, not guaranteed.
- The style is one more thing that can tempt the model toward a bad name. Some styles sit near real cocktail names (a time of day near Sunrise, a place near Manhattan). The spec 0059 check catches false ingredient names, but a borrowed cocktail name relies on the prompt rule alone, so the live proof checks every name against the AC-8 list.
- A name can clash with the drink's taste (a frost name on a warm drink), since the style never changes the drink. That is accepted.
- One new log line on every request, a little more log volume.
- The live proof costs 25 ideas and two manual quota resets.
- The drink itself stays as repeatable as before. Users who want a different drink from the same pantry still get much the same recipe.

**Neutral**:
- Spec 0059 AC-9's note that "the same pantry gives the same name every time" stops being true. Its proof is already done and does not need to run again.
- Feature 134's sample review should include a 5 repeat set, so the model move is checked against this behavior.

## Follow-up

- [ ] Feature 134 (Haiku 5.5 for drink ideas): add one 5 repeat set from pantry A to its sample review, held to this spec's 4 of 5 bar.
- [ ] If users ask for a different drink, and not just a different name, from the same pantry, a flavor direction hint per request is the natural next step. Out of scope here.

## Rationale

Reasoning and options: see [rationale.md](rationale.md).
