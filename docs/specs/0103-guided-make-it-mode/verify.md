# Verify: Guided make it mode · spec 0103 · updated 2026-12-21
_Steps derived from spec 0103 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._
_Milestone 1 (thread on web) only. Timer, keep awake, keys, resume, versions, mocktails, mobile, and submissions get their steps as those milestones land._

## UI / manual
- [ ] Open the Cosmopolitan recipe page → a primary "Make it step by step" button sits directly above the ingredient list (under the mocktail switch when there is one), and it does not print → AC-1
- [ ] Pick ml, type 4 in the batch panel's Servings, then tap the button → the URL is `/en/recipes/cosmopolitan-…/make?unit=ml&servings=4` → AC-1
- [ ] Type 1, or an invalid value like `abc`, in Servings → the link carries no `servings` → AC-1
- [ ] Guided mode covers the whole viewport, above the site header, with Close in the top corner and the drink name beside it → AC-3
- [ ] View source on the guided page → `<meta name="robots" content="noindex">`; the sitemap has no `/make` URLs → AC-3
- [ ] Close after opening from the recipe page → back on the recipe page with its same query → AC-3
- [ ] Open `/en/recipes/cosmopolitan-…/make?unit=cl` in a new tab, press Close → lands on the recipe page; with `&version=<id>` or `&mocktail=1` in the guided URL, the recipe URL gets them back → AC-3
- [ ] The first screen is headed "Get ready" and focus lands on that heading → AC-4, AC-18
- [ ] At 4 servings in ml every line is 4 times the page's ml amount with the unit code (37 ml vodka → 147.9 ml) and the heading adds "Scaled for 4 servings, no dilution" → AC-4
- [ ] At 1 serving in oz each line reads exactly as the recipe page's list (an oz line keeps its original text, e.g. "1 1/2 oz") → AC-4
- [ ] A recipe with dashes at 3 servings reads "6 dashes" with no "≈" volume; a recipe in parts keeps its part text unscaled; an unparsed measure ("a handful") stays as written in every unit → AC-4
- [ ] A Glass row ("Glass: Cocktail glass") follows the ingredients; every row is a real checkbox; Next works with nothing checked; the counter reads "{checked} of {total} ready" → AC-4
- [ ] Switching oz, ml, cl on the checklist changes every amount at once; a recipe with no volume line shows no toggle → AC-4
- [ ] Cosmopolitan shows 3 steps cut from its one paragraph, the text unchanged → AC-5
- [ ] A recipe whose text is one short sentence (e.g. "Mix it as a ordinary drink.") shows composed steps: "Add the ingredients to your shaker", the method, the straining, "Serve in a {glass}", each only when it has a value → AC-5
- [ ] Each step shows "Step n of total", a progress bar, the text in display type, Back and Next; the last step's button reads "Finish"; Back is hidden on the checklist → AC-6
- [ ] With ml, servings above 1, or a non oz unit, each step shows "Ingredients and amounts follow your checklist"; in oz at 1 serving it does not → AC-6
- [ ] Finish shows "Ready to serve" and the drink name; Log it logs a make; the button turns into "Logged {drink}", disabled; the entry shows on the recipe page's made it panel and in Made it history, dated today → AC-13
- [ ] Start over goes back to the checklist with nothing checked and Log it active again → AC-13
- [ ] Go offline, tap Log it → "Couldn't log {drink}, try again", button still active → AC-13, AC-15
- [ ] Log the same drink 20 times today, then once more from guided mode → the spec 0079 limit message → AC-13
- [ ] Throttle the network: while loading, a checklist skeleton shows → AC-15
- [ ] `/en/recipes/not-a-recipe/make` and a well formed slug with an unknown id → "We couldn't find this recipe" with a link → AC-15
- [ ] Block the `fetch_recipe_detail` request → "Couldn't load this recipe" with Retry, and Retry loads it → AC-15
- [ ] In mocktails only mode, open guided mode for an alcoholic recipe → the same unavailable notice the recipe page shows → AC-15
- [ ] Once loaded, go offline: the checklist, every step, Back, Next, and Finish still work → AC-15

## Value sourcing
- [ ] Unit: pick cl on the page, then open → checklist in cl; edit the URL to `unit=l` or `unit=parts` → checklist in oz → Value sourcing (current unit, unit options)
- [ ] Servings: the page's batch panel value; `servings=501` or `servings=2.5` in the URL → treated as 1 → Value sourcing (servings)
- [ ] Amounts: compare the guided checklist at 4 servings with the page's batch panel at scope Everything, dilution None, same unit → identical amounts → Value sourcing (converted, scaled amounts, scaling rule)
- [ ] Glass: the Glass row matches `recipes.glass` → Value sourcing (glass)
- [ ] Straining: a composed fallback step shows `recipes.straining` as stored → Value sourcing (straining)
- [ ] Step text: switch the site to es or ja → steps come from that locale's served instructions; a ja or zh paragraph splits at `。` → Value sourcing (step text, text language)
- [ ] Method label: the composed method step uses the translated method label in each locale → Value sourcing (method label)
- [ ] Log it date: set the device timezone ahead of UTC late in the evening → the entry's date is the device's local today → Value sourcing (madeOn)
- [ ] Log it source: PostHog `drink_logged` has `source: guided_mode` → Value sourcing (Log it), AC-17

## Commands
- [ ] `npx vitest run packages/shared/src/guidedMode.test.ts` → all pass → AC-4, AC-5
- [ ] `pnpm --filter web typecheck` and `pnpm --filter web lint` → clean
- [ ] `pnpm vitest run apps/web/src/app/route-metadata.test.ts apps/web/src/i18n/messages.test.ts` → pass → AC-3, AC-18

## Acceptance-criteria coverage
- AC-1 (unit, servings part): recipe page button steps · version, mocktail, and "Continue making" come in milestone 2
- AC-3: full screen, Close, fallback, noindex steps
- AC-4: checklist steps and the amount comparison
- AC-5: splitting and composed fallback steps
- AC-6: step screen and hint steps
- AC-13: finish, log, failure, and limit steps (version and submission rules come later)
- AC-15: loading, not found, error, unavailable, and offline steps
- AC-2, AC-7 to AC-12, AC-14, AC-16 to AC-18: later milestones
