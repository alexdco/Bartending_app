# Verify: Swap editing admin page · spec 0087 · updated 2026-12-07
_Steps derived from spec 0087 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

## UI / manual

Sign in as an admin (test@bartendingapp.dev) on the web app unless a step says otherwise.

- [ ] Signed out, visit `/en/admin/swaps` and `/en/admin/swaps/<any id>` → redirected to `/en` before any admin markup shows → AC-1
- [ ] Signed in as a non admin, visit `/en/admin/swaps` → redirected to `/en` → AC-1
- [ ] As admin, the admin nav shows "Swaps" right after "Ingredients" and links to `/admin/swaps` → AC-1
- [ ] `/admin/swaps` lists ingredients by English name, 50 per page, with Previous and Next; the count line matches the total → AC-2
- [ ] Type `  LIME ` in search → only names containing "lime" show, back on page 1; search `50%` → empty state "No ingredients match" (the percent sign is literal) → AC-2
- [ ] A spirit row shows bar and non alcoholic counts; a citrus row shows one swap count only → AC-2 (value: `isAlcoholicCategory` on the client)
- [ ] Review state reads "Not reviewed", "Reviewed by script · date", or "Reviewed by admin · date" matching `ingredients.substitutes_source` and `substitutes_reviewed_at` → AC-2
- [ ] Each filter alone and combined (Not reviewed, Used in a live recipe, Translations pending, Alcoholic no non alcoholic swap, Doesn't fit) narrows the list and resets to page 1 → AC-2
- [ ] Block the list request in devtools (offline) and change a filter → the error message shows, no stale rows → AC-2
- [ ] Open Gin → header shows name, category chip, allergens, review state; two sections "Bar swaps" and "Non alcoholic swaps" in rank order. Open Lime → one "Swaps" section → AC-3
- [ ] Visit `/en/admin/swaps/not-a-uuid` and a random valid uuid → "not found" message with a "Back to swaps" link → AC-3
- [ ] A row with a stored ratio like 1.2 shows "Custom (1.2)" selected; saving without touching it keeps 1.2 → AC-4
- [ ] A substitute with allergens the original lacks shows "Adds" plus those allergen labels; one with null allergens shows "check allergens" → AC-4 (value: `addedAllergens`)
- [ ] A row with a note shows "Translated n/8"; edit the note → it reads "Translations update after translate-catalog"; a row with no note shows only the hint → AC-4
- [ ] Add swap: type "lim" on Gin; Gin itself and swaps already listed are missing; a null category ingredient shows "category not set, classify it first" disabled → AC-5
- [ ] On Lime, an alcoholic candidate shows "alcoholic" disabled; on Gin with 5 bar swaps alcoholic candidates show "bar swaps full" → AC-5
- [ ] Pick "Non alcoholic gin" on Gin → it lands at the end of "Non alcoholic swaps" with ratio 1 and no note → AC-5
- [ ] Lime: move lemon below grapefruit, set grapefruit to 0.75, Save → "Saved", the page reloads from the database with the new order. Open Quick Build with lime 86'd → grapefruit first at 0.75 times the amount → AC-6, AC-8
- [ ] Reorder two swaps without touching notes, Save, view the recipe page in `es` → Spanish notes still show → AC-6
- [ ] Remove every Gin swap and Save → the confirm asks "Gin will show 'No good substitute'…"; Cancel saves nothing; Save anyway → list shows "Reviewed by admin" → AC-6, AC-10
- [ ] Make a save fail (block the request) → the error shows and every unsaved edit stays on screen → AC-6
- [ ] On a reviewed ingredient, "Mark as not reviewed" is disabled while there are unsaved edits; with none, confirm it → swaps still show in Quick Build, list shows "Not reviewed" → AC-7
- [ ] The button is hidden on a not reviewed ingredient → AC-7
- [ ] Edit a note, then click another admin tab, press back, and close the tab → each prompts first → AC-12
- [ ] In the SQL editor set a Lime swap's substitute category to `liqueur`; reload the editor → it sits under "Doesn't fit anymore" with "alcoholic", Save is disabled until removed. Restore the category afterwards → AC-13
- [ ] On Gin, reclassify a bar swap's substitute to `other` → it shows at the end of "Non alcoholic swaps" and the page says "Unsaved changes" → AC-13
- [ ] Switch the admin UI to each locale (es, fr, pt, ru, hi, ja, ko, zh) on both pages → no missing key warnings in the dev server log → AC-14

## Commands

- [ ] Paste `supabase/tests/swap_editing_admin_check.sql` into the SQL editor → every line PASS → AC-1, AC-2, AC-6, AC-7, AC-9, AC-10, AC-12
- [ ] `pnpm vitest run packages/shared/src/adminSubstitutes.test.ts packages/shared/src/substitutes.test.ts packages/shared/src/ingredientSubstituteProposals.test.ts` → all pass → AC-4, AC-5, AC-9, AC-11, AC-13
- [ ] `pnpm vitest run apps/web/src/i18n apps/web/src/app/route-metadata.test.ts` → the swap keys pass the plural, Chinese, Korean, and placeholder checks → AC-14
- [ ] `pnpm --filter @bartendingapp/shared propose-ingredient-substitutes --all --limit 5` → prints "Skipped N admin edited ingredients"; `--include-admin` without `--all` exits with an error → AC-11
- [ ] With `--all --include-admin`, the review file holds `current` for admin edited entries and a warning prints → AC-11
- [ ] Generate apply SQL, then admin save one of its ingredients, then run the SQL → it raises "apply blocked: admin edited ingredients: …" and nothing changes → AC-11
- [ ] Run apply SQL in one SQL editor tab without committing, then admin save one of its ingredients → the save waits until the apply finishes → AC-11, AC-12
- [ ] Fire two saves of one ingredient at once (two tabs) → exactly one list is stored, never a mix → AC-12

## Value sourcing coverage

- List counts: compare a row's bar and non alcoholic counts with `select rank from ingredient_substitutes where ingredient_id = …` (vary: spirit vs citrus)
- Translations pending: delete one locale's translation row for a noted swap → the marker appears; restore it → it clears
- Doesn't fit: vary the substitute's category as in the AC-13 steps
- Used in a live recipe: soft delete the only recipe using an ingredient → it drops out of the filter
- Ratio options: a stored non preset ratio shows as Custom; presets come from `SUBSTITUTE_RATIO_PRESETS`
- Translation total: equals the count of non English `supported_locales` (8 today)
- Save stamps: after a save, `substitutes_source = 'admin'` and `substitutes_reviewed_at` is the save time; after Mark as not reviewed both are null
- Apply guard: reads `substitutes_source` when the SQL runs, not when the file was generated (the "save after generate" step)

## Acceptance criteria coverage

- AC-1: nav and redirect steps, SQL check · AC-2: list steps, SQL check · AC-3: editor layout and not found · AC-4: ratio, allergens, translation status · AC-5: Add swap steps · AC-6: Lime save, reorder, empty save, failed save · AC-7: Mark as not reviewed · AC-8: Quick Build after save · AC-9: SQL check, shared tests · AC-10: SQL check, empty save · AC-11: script commands · AC-12: leave guard, concurrency · AC-13: reclassify steps · AC-14: locale walk, i18n tests
