# 0113 · Standalone batch calculator: verify steps

Drafted by `/develop` from the acceptance criteria and the Value sourcing table in [index.md](./index.md). You can run each step as a guest, on web (`/en/batch`) and on mobile (Menu, then Batch calculator). Skip any that don't apply.

## Acceptance criteria

- [x] 1. **AC-1**: On mobile, the Menu's Plan group lists "Batch calculator" with a flask icon right after Party, and tapping it opens the calculator. On web, the pantry dropdown lists "Batch calculator" as the 4th entry, and it shows as the current entry on `/batch`.
- [x] 2. **AC-2**: With no draft, the calculator opens with one empty row. Add rows until the Add button disables at 30. Removing the only row leaves one empty row. "Clear all" asks first, then resets the rows and the controls.
- [x] 3. **AC-3**: Type "gin". Suggestions appear after a short pause. Pick one and check the row links (it shows the catalog badge). Type "  House syrup  " and leave the field: it stays as a custom name, trimmed. Editing a linked name unlinks it.
- [x] 4. **AC-4**: The Measure dropdown lists 23 units (volume, then `part`, then counts). A new row defaults to oz, and `each` reads "each". The labels change when you switch the language.
- [x] 5. **AC-5**: `1,5`, `3/4`, `1½`, `2 – 3`, and `1/2 to 3/4` are accepted. `abc`, `1/0`, `0`, `3-2`, and `2 oz` each show the row error, and that row is left out of the result. On Android you can type `/` and `-`.
- [x] 6. **AC-6**: Pick Stir, and dilution moves to 20% with the method hint. Pick 25% yourself, then change the method: it stays at 25%. A `part` row shows "1 part =". Switching to ml converts the part size.
- [x] 7. **AC-7**: 2 oz gin, 3/4 oz lemon juice, and 1–2 dash bitters at 10 servings with Stir give Gin 20 oz, Lemon juice 7.5 oz, Bitters 10–20 dashes (≈ 0.2–0.4 oz), Water 5.5–5.6 oz, and a Total of 33.3–33.5 oz. With servings empty, the result area shows "Enter a number of servings", never a zero total.
- [x] 8. **AC-8**: A custom row typed Citrus is left out under "except citrus". An untyped custom row shows "uncategorized" under that scope and under "alcohol only". A catalog gin counts under "alcohol only".
- [x] 9. **AC-14**: "2 each" on a Spirit row and on an untyped row at 10 servings both show 20. A layered shot on the recipe page still follows its shooter rule.
- [x] 10. **AC-9**: Add the same catalog ingredient on two rows and switch to the custom scope. Unchecking one leaves the other in. A row added after that starts checked.
- [x] 11. **AC-10**: Build a draft, then reload the web page or force stop the mobile app: the draft comes back. Put a corrupt value (or `"version": 2`) under the `batch-calculator-draft` key: the calculator opens empty with no error. Nothing is written to Supabase.
- [x] 12. **AC-11**: In mocktails only mode (the under age mode), the "alcohol only" scope is hidden, the type picker has no Spirit, Liqueur, or Wine & beer, search shows only mocktail ingredients, and an alcoholic row from an earlier draft shows a note and is left out. Verified live on web on 2026-12-31. On mobile the hidden scope, the limited type picker, and the limited search were seen live; the restored alcoholic row note could not be seeded on the emulator.
- [x] 13. **AC-12**: Copy the AC-7 batch and paste it. You get the header (servings and dilution), one line per ingredient, water, and total. "Copied" shows, and Copy is disabled while there is no result. In French the amounts use a decimal comma.
- [x] 14. **AC-13**: Switch through all nine languages on both apps: no raw keys and no leftover English. On mobile, the recipe page batch panel is translated too.

## Value sourcing

- [x] 15. The Menu item and the dropdown entry read `batchCalculator.title` and open `/batch`.
- [ ] 16. Search results come from `search_ingredients`, in the app's language, filtered in mocktails mode.
- [x] 17. The unit labels come from `batchCalculator.units.<unit>`.
- [x] 18. A row's amount error matches `parseBatchAmount`.
- [x] 19. A catalog row's category matches `ingredients.category` for that id.
- [x] 20. The lines, water, and total match the recipe page panel for the same lines (`computeBatch`).
- [x] 21. The method default and hint match `defaultDilutionFor` and stop once you pick a dilution.
- [x] 22. The draft lives under the `batch-calculator-draft` device storage key.
- [x] 23. The copied text matches the screen line for line.
- [x] 24. The blocked hints show in order: servings, dilution percent, part size, rows.
- [ ] 25. Mocktails mode comes only from `useMocktailsOnly` (the under age mode), not the adult drink filter.
