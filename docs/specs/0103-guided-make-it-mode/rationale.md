# 0103. Guided make it mode: rationale

## Context

The recipe page is built for reading and deciding: photo, ingredients, instructions, ratings, comments, notes. Once someone actually starts making the drink, it gets in the way. The text is small, the instructions are one block, the screen locks mid shake, and nothing tells you how long to shake. Quick Build (spec 0023) already solved the "large type, screen awake" half for bartenders, but it is condensed on purpose (one arrow joined line) and lives in Bartender Mode. Home users need the opposite: more hand holding, one step at a time.

The data sets hard limits. Instructions are one free text field per recipe, translated into 9 languages. Of 719 recipes with instructions, 350 have one step per line (rows already cleaned up) and the rest are one TheCocktailDB paragraph; a few are junk ("Mix it as a ordinary drink."). 241 name a time in seconds, 402 are shake or stir, and 44 have no method. Recipes also come in three shapes: catalog recipes, private versions (spec 0083, lines plus instructions only, with glass and method from the original), and pending submissions (spec 0064, free text measures, no method, their own table).

The recipe page already carries state the drink depends on: the unit toggle, the batch servings, the spec 0083 version switcher, and the spec 0076 mocktail switch with per line picks. Guided mode that ignores these would show a different drink from the one the user just set up. The made it log (spec 0079) already exists for any session, and the glossary (spec 0084) is designed but not built.

Catalog recipes store `glass`, `method`, and `straining` only. Ice and garnish exist only on bar house recipes, so for catalog recipes they live only in the instructions text (confirmed against the live schema during the cross check).

The workspace is the whole monorepo: shared logic in `packages/shared`, a screen on each of `apps/web` and `apps/mobile`, and no Supabase change. The project builds Tracer Bullet style.

## Options considered

### Option 1: A mode inside the recipe page

Add a guided overlay to the existing recipe page and screen, with no URL of its own, using the page's already loaded data and state directly.

**Pros**:
- No param passing: the unit, servings, version, and mocktail state are right there.
- No new routes.

**Cons**:
- No deep link, and a web refresh loses your place.
- Ties a full screen, keyboard driven, keep awake experience to the recipe page's already busy component tree (the reason spec 0023 gave Quick Build its own route).
- Submissions have no recipe page, so they'd need a different path anyway.

### Option 2: Client side guided mode built from existing data, with shared step logic (chosen)

Its own route on each app. It reads what each recipe kind already serves, cuts steps from the instructions with a pure shared function, falls back to steps composed from structure, and keeps progress on the device only.

**Pros**:
- Works for every recipe today in every language: no migration, backfill, or translation run.
- One shared, tested module for steps, timer, and resume; both apps stay in step.
- Deep linkable, survives refresh, follows the stack navigation work (spec 0102).

**Cons**:
- Step quality depends on the text; old paragraphs split imperfectly.
- Timer placement depends on keyword tables per language.
- State has to be passed through URL params.

### Option 3: Stored structured steps

Add a `steps` array (with optional timer seconds per step) to recipes, filled once by a script or Haiku and reviewed like other seeds, then translated by the catalog translation job.

**Pros**:
- Clean, deliberate steps and exact timer placement.
- Steps could later feed print, Quick Build, or voice.

**Cons**:
- A migration, a 719 row backfill with review, translation into 9 locales, and new admin and submission form fields to keep it filled.
- Versions and submissions would still need a fallback, since users write free text.
- Blocks the feature on a content pipeline for a benefit you can add later.

## Rationale

Option 2 wins on the force that matters most: "any recipe opens a guided mode" must hold on day one across three recipe shapes and 9 languages. Half the catalog is already one step per line, so splitting gives good steps for those, and the composed fallback guarantees nobody hits a dead end on the junk rows. Option 3 would produce nicer steps, but it costs a content pipeline before anyone can use the feature, and versions and submissions would still need Option 2's splitter. It stays as a later upgrade if the split quality proves poor (noted in Follow-up).

Option 1 is the simplest, but it breaks on two things you chose: resume across a refresh, and submissions, which have no recipe page. A dedicated route costs some param passing, and the param list is short and already partly exists (`?mocktail=1`, `?version`).

Calls made along the way, each with its runner up:
- **Sentence splitting** is a small shared regex over the listed terminators, not `Intl.Segmenter`, because Hermes on mobile doesn't ship `Intl.Segmenter` and both apps must split the same way. Runner up: `Intl.Segmenter` on web only, rejected because the fingerprint must match across apps.
- **The 12 character merge** stops "Serve." or "Enjoy!" from becoming its own screen. Runner up: no merging, which gives throwaway steps.
- **Timer defaults** of 12 seconds for shake and 30 for stir sit inside the common 10 to 15 and 20 to 30 ranges used in the catalog's own text. The 3 to 120 second clamp guards against misreads like "Shake for 2 minutes then…" parsing oddly. Runner up: 15 and 20, which is less typical for stirred drinks.
- **Resume in `sessionStorage` on web** keeps it per tab and lets it clear itself, which suits a 2 hour window. Runner up: `localStorage`, which would leak resume prompts across tabs and days.
- **FNV 1a fingerprint** is tiny, synchronous, and the same on both runtimes. It is not for security, only for change detection. Runner up: SHA 256 through Web Crypto or `expo-crypto`, which is asynchronous and more than this needs.
- **`picks` in the URL** lets guided mode honor the exact mocktail on screen. Runner up: dropping picks and using default swaps, which can differ from what the user picked.
- **No sound on the timer** avoids a new native dependency and silent mode handling, as you chose.
- **Units match the recipe page toggle (`oz`, `ml`, `cl`)**, settled on 2026-12-21 when `/develop` found the first draft had borrowed Quick Build's `oz`, `ml`, `parts` set. Guided mode carries the unit the page shows and reuses the page's amount text, so it always shows the amounts the user just saw. Runner up: Quick Build's set, rejected because a `cl` choice on the page would have opened in a different unit and needed a second amount path (`computeParts`) on both apps.
