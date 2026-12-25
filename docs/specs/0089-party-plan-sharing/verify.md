# Verify: party plan sharing with a co host · spec 0089 · updated 2026-12-09
_Steps derived from spec 0089 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

Before any step: `20261209120000_party_plan_sharing.sql` is applied in the dashboard, `database.types.ts` is regenerated, and the security advisor shows nothing new.

## Commands
- [ ] Paste `supabase/tests/party_plan_sharing_check.sql` into the SQL editor → every report line is `PASS` → AC-1, AC-2, AC-6, AC-9, AC-10, AC-11
- [x] `pnpm test` → shareLinks, partyPlans, and analytics tests pass → AC-1, AC-2, AC-10, AC-12
- [ ] Fetch `/{locale}/p/{live token}` with no cookies → 200, HTML has `<meta name="robots" content="noindex">`, `og:title` is the plan name, `twitter:card` is `summary_large_image`, no `<meta name="description">` → AC-7
- [x] Fetch `/sitemap.xml` → no `/p/` URL → AC-7

## UI / manual (web)
- [ ] Sign in as a non guest owner, open `/en/party/{id}` → "Share link" switch is off; turn it on → link `https://{site}/en/p/{22 chars}` and a Share button show; Share copies (or opens the share sheet) with "Link copied" → AC-1
- [ ] Switch the app to French and turn sharing on for another plan → the link has `/fr/p/` (locale segment comes from the sharer's current locale) → AC-1, Value sourcing
- [ ] While a change saves → the switch and Reset link are disabled; force a failure (go offline at the network level mid change) → switch reverts and "Couldn't update sharing, try again" shows → AC-1
- [ ] DevTools offline (spec 0086 banner up) → switch and Reset link are disabled with the "Unavailable offline" name → AC-1
- [ ] As a guest, open a plan → "Sign in to share this plan" with a link to `/account`, no switch → AC-1
- [ ] Open the link in a private window (no account) with a 20 guest, 3 drink plan → name, date, guests, drinks per guest, planned and actual servings, each drink's batch, and the merged list match the owner's page in the same unit; no inputs, ticks, "In your pantry", Remove, or Add to shopping list → AC-2
- [ ] Owner changes guests 20 → 30 → reload the shared page → servings and bottles update → AC-2
- [ ] Owner with an approved display name → "A party plan by {name}"; owner without one → no owner line → AC-2, Value sourcing
- [ ] On the shared page switch oz → ml → every batch line and merged total changes, bottles stay "750 ml"; reload → back to the plan's unit; owner's plan unit is unchanged → AC-3
- [ ] Turn on mocktails only mode as the viewer → an alcoholic drink shows the hidden notice, the even split runs over the remaining drinks; no batch renders before the mode is known → AC-4
- [ ] A plan whose drink recipe was moderated → "This drink is no longer available", no Remove; a 1 guest × 1 drink plan with 3 drinks → "No servings for this drink in this plan" on two drinks; an override over 500 → "Over 500 servings"; all drinks excluded → "Nothing to shop for yet" → AC-5
- [ ] Owner resets → old link shows the 404 message with "Browse drinks", new link works; owner turns sharing off → both 404; `/en/p/not-a-token` → same 404 body → AC-1, AC-6
- [ ] Load the shared page, then turn sharing off in another tab and refocus → the client refetch shows the same unavailable message in place of the plan → AC-6
- [ ] Owner opens their own link → "Open your plan" goes to `/en/party/{id}`; a second signed in user sees no such button → AC-9, AC-11
- [ ] Print the shared page → header as text, drink cards and merged list in the chosen unit; no nav, unit chips, or buttons → AC-8
- [ ] Offline, open a shared link → the standard offline page, never a cached plan → AC-7
- [ ] Owner plan page regressions: header autosave, add, edit servings and dilution, remove a drink, send to shopping list all still work; the plans list reorders by last edit → AC-10
- [ ] Collections sharing (spec 0073 AC-7) still enables, copies, resets, and disables as before → Consequences

## UI / manual (mobile)
- [ ] Plan screen as a signed in owner → "Share link" switch; on → web URL shows and Share opens the native sheet; off and Reset ask to confirm → AC-1
- [ ] Build with `EXPO_PUBLIC_SITE_URL` empty → the switch works but no URL or Share button shows → AC-1
- [ ] Guest → "Sign in to share this plan" opens the account screen → AC-1
- [ ] Screen reader on the switch → announces "Share link" and its on/off state → AC-13

## Analytics and strings
- [ ] PostHog live events: enable and reset each send `party_plan_shared` with only `action`; disable sends nothing; printing sends `party_plan_printed` with `source: owner` or `source: shared` → AC-12
- [ ] Each of the nine web and mobile locales shows every new string translated, with locale formatted numbers on the shared page; the unit chip group has a translated label → AC-13

## Acceptance-criteria coverage
- AC-1 covered by the owner switch, locale, saving/failure, offline, guest, reset/disable, and mobile steps · AC-2 by the anon view, live edit, owner line, and SQL checks · AC-3 by the unit step · AC-4 by the mocktails step · AC-5 by the drink states step · AC-6 by the reset/disable/malformed and client refetch steps plus SQL checks · AC-7 by the metadata, sitemap, and offline steps · AC-8 by the print step · AC-9 by the owner link step · AC-10 by the SQL checks and owner regression step · AC-11 by the SQL checks and second user step · AC-12 by the analytics step · AC-13 by the strings and screen reader steps
