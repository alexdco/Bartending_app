# Verify: Google and Apple sign in · spec 0044 · updated 2026-12-19
_Steps derived from spec 0044 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

**Covers so far:** web Google (build plan steps 2 to 5). Needs Slice 0 first (Google Cloud web client, Supabase Google provider and Manual linking on, `<site>/auth/callback**` in the redirect allow list) and `NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=true` in `apps/web/.env.local`. Run the conflict code spike (step 2a) before these, and fix the Conflict codes map in `packages/shared/src/auth.ts` if the real codes differ.

## Spike (build plan 2a, do first)
- [x] As a fresh guest, link a Google account already linked to another user → note the `error_code` and whether it arrives in the query or the hash of `/auth/callback` → AC-2
  Result (2026-12-19): `error=server_error&error_code=identity_already_exists` in the query string.
- [x] As a fresh guest, link a Google account whose email matches an existing email and password user → note the `error_code` (or whether the link simply succeeds) → AC-3
  Result (2026-12-20): `error=invalid_request&error_code=email_exists` in the query string; the fallback sign in then joined Google onto the email user (same `user_id`). Both codes are already in the Conflict codes map.

## UI / manual (web)
- [x] Flag unset → `/account` as a guest shows no Google button and no "or" divider; the email form looks exactly as before → AC-5, AC-14
- [x] Flag on → the Google button sits above the email fields with an "or" divider; it follows Google branding in light and dark theme → AC-5
- [x] Guest with 3 pantry items taps Continue with Google, picks a new Google account → lands on `/account` signed in; in SQL, `auth.users.id` is unchanged, `is_anonymous = false`, and the 3 `pantry_items` rows remain → AC-1
- [x] Same run: PostHog gets `account_linked {method: "google"}` once; reloading the callback URL afterwards sends nothing new → AC-12
- [x] Same run: a user with an empty `display_name` gets the Google name as their pending name; a user already named "Sam" keeps "Sam" → AC-6
- [x] Guest with a favorite taps Google with an already linked Google account → the callback shows the warning naming Google; Cancel returns to `/account` still a guest with the favorite → AC-2
- [x] Same, Continue → Google shows its account picker again → lands in the existing account and `signed_in {method: "google"}` fires → AC-2, AC-12
- [x] Fresh guest with no data taps Google with an already linked account → switches with no warning → AC-2
- [x] Guest on `/es/account` (no stored locale on the existing account) switches through the fallback → the account's `user_preferences.locale` becomes `es`; an account with a locale keeps its own → AC-13
- [x] Email and password user taps Google with the same verified address → ends in the same `user_id` (via the fallback) → AC-3
- [x] Close the Google picker (or press Back from it) → back on `/account` with no error, still the guest → AC-8
- [x] Turn Manual linking off in Supabase, tap Google → "Sign in with Google isn't available right now" with a link back, guest intact → AC-9
- [x] Offline, tap Google → inline error under the buttons, guest intact → AC-9
- [x] Double click the Google button → only one Google redirect starts (the button disables) → AC-5
- [x] Google only account on `/account` → no Change email and no Change password cards; an email account still sees both → AC-7
- [x] Email sign up still shows "Check your inbox" and fires `account_linked {method: "email"}`; email sign in fires `signed_in {method: "email"}`; confirmation and reset links still work through `/auth/callback` → AC-12, AC-14

## Value sourcing
- [x] The redirect goes to `<current origin>/auth/callback?provider=google&intent=link` (a preview deployment returns to itself, not production) → Value sourcing: Web OAuth `redirectTo`
- [x] The fallback retries the provider read from the callback's own `provider` param → Value sourcing: Web callback provider
- [x] The warning shows only when one of `pantry_items`, `favorites`, `shopping_list_items` has a row; block one table's select (or go offline after landing) and the warning still shows (fails closed) → Value sourcing: guest has data
- [x] Analytics `method` matches the button tapped; email hooks send `email` → Value sourcing: Analytics method

## Commands
- [x] `npx vitest run packages/shared/src/auth.test.ts packages/shared/src/analytics.test.ts apps/web/src/auth` → all pass → AC-2, AC-6, AC-7, AC-8, AC-9, AC-12
- [x] `pnpm --filter web lint` and `pnpm --filter @bartendingapp/shared typecheck` → clean

## Acceptance-criteria coverage
- AC-1 linked same user · AC-2 warning, cancel, continue, silent switch · AC-3 same email · AC-5 flag, placement, double tap · AC-6 name · AC-7 email actions hidden · AC-8 cancel · AC-9 unavailable and offline · AC-12 events · AC-13 locale · AC-14 email flows unchanged
- Not yet buildable here: AC-4 (mobile and Apple), AC-10, AC-11, AC-15 (later slices)
