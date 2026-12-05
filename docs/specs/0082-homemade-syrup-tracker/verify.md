# Verify: Homemade syrup tracker · spec 0082 · updated 2026-12-05
_Steps derived from spec 0082 acceptance criteria and its Value sourcing table. `/check verify` runs these; `/test` locks the durable ones._

Setup: sign in as the test admin (or use a guest). Add Simple Syrup, Grenadine, Honey Syrup, and Vodka to the pantry. Dates below are relative to your device's local today.

## UI / manual (web `/pantry`, then the same on mobile)
- [ ] Vodka's row looks exactly as before; Simple Syrup, Grenadine, and Honey Syrup rows each show a quiet "Made it? Add date" link; the add search and its rows are unchanged → AC-1
- [ ] Open the link on Simple Syrup: the date defaults to today, a 1:1 / Rich 2:1 choice shows with 1:1 selected; on Grenadine and Honey there is no type choice → AC-2
- [ ] In the web editor type tomorrow, then a date 366 days ago: each shows an inline message and Save stays disabled; 365 days ago is accepted. On mobile the picker won't go past today or before today − 365 → AC-2
- [ ] Save Simple Syrup 1:1 at 25 days ago: the row shows "Made 25 days ago", "Use soon" with the clock icon, and "keeps about 30 days"; the state is text plus icon, not color alone → AC-3, AC-4
- [ ] Set Simple Syrup to today, yesterday, and 2 days ago: "Made today", "Made yesterday", "Made 2 days ago" → AC-3
- [ ] Grenadine at 4, 5, 6, 7 days ago: Fresh, Use soon, Use soon, Past safe window. Simple Rich 2:1 at 143, 144, 180: Fresh, Use soon, Past. Honey at 11 and 14: Use soon, Past (honey window is 14) → AC-4, AC-14
- [ ] Set Grenadine to 9 days ago and Simple Syrup 1:1 to 31 days ago: a banner at the top names both, Grenadine first ("…made 9 days ago, keeps about 7 days"), each with "Made a fresh batch" and "Remove". A Use soon syrup is not in the banner → AC-5
- [ ] Switch the locale to Russian and to Japanese: the banner and row day counts read naturally (Russian: день / дня / дней); a long name wraps instead of cutting off → AC-5, AC-17
- [ ] "Made a fresh batch" on Grenadine: it leaves the banner at once, the row shows "Made today" and Fresh. For Simple Syrup set Rich 2:1 first, then fresh batch: it stays Rich 2:1 → AC-6
- [ ] Go offline (devtools) and tap "Made a fresh batch": the entry returns with an inline error beside it → AC-6
- [ ] "Remove" on a banner entry: the pantry row disappears; offline, it comes back with an inline error → AC-7
- [ ] Tap a tracked row's age: the editor opens prefilled with the stored date and type; change both and save; then choose "Not homemade": the row returns to "Made it? Add date" → AC-8
- [ ] With Simple Syrup past its window, the Simple Syrup recipes still count it as owned on Drink ideas, recommendations, and the shopping list → AC-9
- [ ] Sign up from a guest that has a tracked syrup: the batch is still there after sign up → AC-11
- [ ] Web admin `/admin` ingredients: each row has a "Syrup kind" select (None, Simple syrup, Grenadine, Honey syrup, Orgeat, Flavored syrup); set Vodka to Honey and save, then back to None → AC-12
- [ ] Turn on mocktails only mode: rows and the banner behave the same; the banner never names a syrup the list hides → AC-15
- [ ] With PostHog debug on: saving from a row sends `homemade_batch_saved` {kind, variant, action: set or edit, surface: row, platform}; a banner fresh batch sends surface banner, action fresh_batch; "Not homemade" sends `homemade_batch_untracked`; banner Remove sends `syrup_removed_from_warning`; opening the pantry with a Past or Use soon syrup sends `syrup_window_warning_shown` once, and not again after a save. No names or dates in any payload → AC-16
- [ ] Keyboard only on web: Tab to "Made it? Add date", Enter opens the editor, Escape closes it and focus returns; every banner button announces its syrup ("Remove Grenadine") → AC-17

## Value sourcing (one step per row)
- [ ] Is trackable: a syrup an admin set to None shows no link; setting a kind shows it → `fetch_pantry_items.syrup_kind`
- [ ] Kind label: the admin select and editor read the localized kind names in each locale → `homemadeSyrup.kind.<kind>`
- [ ] Date made: the row's age matches the date saved, also after a reload → `fetch_pantry_items.made_on`
- [ ] "Today": set the device clock to 23:30 and save "today", then let it pass midnight and focus the screen again (mobile) or re-render (web): the age becomes "Made yesterday". Repeat in a time zone east of UTC (UTC+13) late in the evening: saving today still succeeds (server slack) → `localToday(new Date())`
- [ ] Age in days: across a daylight saving change (a date before the March or November switch), the count is whole days, never off by one → derived, `Date.UTC` day math
- [ ] Window days: Simple 1:1 shows 30, Rich 180, Grenadine 7, Honey 14, Orgeat 14, Flavored (Mint Syrup) 7 → `SYRUP_KINDS`
- [ ] State: the age 1 below each window boundary is Use soon and the boundary itself is Past → `syrupFreshness`
- [ ] Banner names: in Spanish the banner shows the Spanish ingredient name → the RPC's localized `name`
- [ ] Editor default date: a new batch defaults to today → `localToday`
- [ ] Type choice shown: only Simple syrup offers 1:1 / Rich 2:1 → `syrup_kind === 'simple'`
- [ ] Default type: editing a Rich batch opens on Rich; a new one opens on 1:1 → stored `variant`, else `standard`
- [ ] Fresh batch date and variant: after a fresh batch, the date is today and the type is unchanged → `localToday`, stored `variant`
- [ ] Server "today" bound: a direct upsert of today + 2 is rejected, today + 1 is accepted → `current_date` (UTC) + 1 (covered by the SQL check below)
- [ ] Admin current kind: the select opens on the stored kind after a reload → `ingredients.syrup_kind` via `fetchAdminIngredients`
- [ ] Analytics platform: web events carry `platform: web`, mobile events `platform: mobile` → the app's analytics helper

## Commands
- [ ] Paste `supabase/tests/homemade_syrup_check.sql` into the SQL editor → every line PASS (kind list twin, RLS isolation, each trigger rejection, the old batch type only edit, the FK and cascades, the AC-18 projection, matching, and the admin RPC) → AC-9, AC-10, AC-11, AC-12, AC-18
- [ ] Paste `supabase/tests/mocktails_only_lists_check.sql` → every line PASS → AC-9 (no other pantry consumer changed)
- [ ] Run the Supabase security advisor → no new finding for `homemade_batches`, `homemade_batches_validate`, or `admin_set_ingredient_syrup_kind`
- [ ] `pnpm vitest run packages/shared/src/homemadeSyrup.test.ts packages/shared/src/analytics.test.ts` → all pass → AC-4, AC-10, AC-14, AC-16
- [ ] `pnpm vitest run apps/web/src/i18n apps/mobile/src/i18n` → all pass (key parity, plural forms, placeholders) → AC-17
- [ ] `pnpm --filter @bartendingapp/shared typecheck && pnpm --filter web typecheck && pnpm --filter mobile typecheck` → clean

## Acceptance-criteria coverage
- AC-1 row link · AC-2 editor and date bounds · AC-3 age display · AC-4 boundaries and the unit tests · AC-5 banner and locales · AC-6 fresh batch and rollback · AC-7 remove and cascade · AC-8 edit and untrack · AC-9 matching step and both SQL checks · AC-10 SQL check and unit tests · AC-11 sign up step and SQL check · AC-12 admin step and SQL check · AC-13 seed applied (27 rows, checked live 2026-12-05) · AC-14 honey and windows steps, rationale.md "Window sources" · AC-15 mocktails only step · AC-16 analytics step and unit tests · AC-17 locale, keyboard, and i18n tests · AC-18 kind cleared steps and SQL check
