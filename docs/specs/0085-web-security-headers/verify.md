# Verify: Web security headers · spec 0085 · updated 2026-12-20
_Steps derived from spec 0085 acceptance criteria. `/check verify` runs these; `/test` locks the durable ones._

## Commands
- [ ] `curl -sI https://<preview>/` (the proxy's locale redirect) → the six fixed headers and `Content-Security-Policy-Report-Only` are present. If they are missing on Vercel, record it in the spec and narrow AC-1 to AC-7 (Vercel's own HSTS covers it) → AC-1 to AC-7
- [ ] `curl -sI https://<preview>/en`, `/en/recipes/<slug>`, `/robots.txt`, and one `/_next/static/chunks/<file>.js` → each shows `Strict-Transport-Security: max-age=63072000; includeSubDomains` (no `preload`) → AC-1
- [ ] Same responses → `X-Content-Type-Options: nosniff` → AC-2
- [ ] Same responses → `X-Frame-Options: DENY`, and the CSP contains `frame-ancestors 'none'` → AC-3
- [ ] Same responses → `Referrer-Policy: strict-origin-when-cross-origin` → AC-4
- [ ] Same responses → `Permissions-Policy` exactly as AC-5 → AC-5
- [ ] Same responses → `Cross-Origin-Opener-Policy: same-origin`, no `Cross-Origin-Embedder-Policy` → AC-6
- [ ] Same responses → `Content-Security-Policy-Report-Only` present and no `Content-Security-Policy` → AC-7
- [ ] `curl -sI -X POST https://<preview>/api/csp-report` → `204` and the same headers → AC-1 to AC-7
- [ ] `curl -X POST -H "content-type: application/csp-report" --data '{"csp-report":{"document-uri":"https://x/en?a=1","effective-directive":"img-src","blocked-uri":"https://evil.example/p.png?t=1"}}' https://<preview>/api/csp-report` → `204`, empty body, one `csp_violation` line in Vercel Logs with no `?a=1` or `?t=1` → AC-11
- [ ] Same POST with `content-type: text/plain`, with `blocked-uri` `chrome-extension://a`, with malformed JSON, and with a 9000 byte body → `204` each, no log line → AC-11
- [ ] `pnpm vitest run apps/web/src/security apps/web/src/app/api/csp-report` → all pass → AC-1 to AC-11, AC-13

## Value sourcing
- [ ] Supabase origin: the preview's CSP `connect-src` and `img-src` hold the origin of that deployment's `NEXT_PUBLIC_SUPABASE_URL`. A preview on another Supabase project shows both that origin and `ctuzjhhpnkkhooneporu.supabase.co` in `img-src` → AC-7
- [ ] Image hosts: `img-src` holds `https://www.thecocktaildb.com` and each `REMOTE_IMAGE_PATTERNS` host once (no duplicates) → AC-7
- [ ] PostHog API origin: with `NEXT_PUBLIC_POSTHOG_HOST` set on the deployment, its origin is in `connect-src`. A local build with it empty has no `posthog` in the CSP → AC-8
- [ ] PostHog assets origin: `us.i.posthog.com` gives `https://us-assets.i.posthog.com` in both `script-src` and `connect-src` (EU gives `eu-assets`) → AC-8
- [ ] Preview flag: a preview's CSP contains `https://vercel.live` and `frame-src https://vercel.live`. The production deployment's CSP has no `vercel.live` → AC-9
- [ ] Dev flag: `pnpm --filter web dev`, `curl -sI http://localhost:3000/en` → report only header with `'unsafe-eval'` and `ws: wss:`, even with `CSP_MODE` temporarily set to `enforce` → AC-10
- [ ] Header name and mode: `CSP_MODE = "report-only"` gives `Content-Security-Policy-Report-Only`. The enforce PR gives `Content-Security-Policy` ending in `upgrade-insecure-requests` → AC-7, AC-13
- [ ] Report fields: the logged line's `disposition`, `directive` (effective, else violated), `blocked`, `document`, `source`, `line` map from the report fields, query and fragment stripped → AC-11

## UI / manual
- [ ] On a preview with DevTools open, run `fetch("https://example.com")` from the console on `/en` → a CSP report only warning and one `csp_violation` line in Vercel Logs → AC-7, AC-11
- [ ] Walk, on a preview then production, with DevTools open: home, search, recipe detail (JSON-LD and a Supabase hero image), the age gate on first visit, the theme switch, the Mocktails only filter, guest pantry, drink ideas, a comment or submission photo preview (`blob:`), sharing a recipe, the recipe card route, Google and Apple sign in to `/auth/callback`, email sign in and password reset, the account page, an admin page, and PostHog events after analytics consent → zero CSP console errors, zero `csp_violation` lines → AC-12
- [ ] Share a recipe → the share sheet opens or the link is copied → AC-5
- [ ] Note the production deploy date. Check Vercel Logs daily for `csp_violation`, grouped by `directive` and `blocked` → 7 consecutive clean days → AC-12
- [ ] After the enforce PR deploys: `curl -sI` shows `Content-Security-Policy` (no report only header) with `upgrade-insecure-requests`, and the AC-12 walk again works → AC-13

## Acceptance-criteria coverage
- AC-1 to AC-6: Commands steps 1 to 9, plus the vitest run
- AC-7: Commands 8 and 9, Value sourcing 1, 2, 7, UI 1
- AC-8: Value sourcing 3 and 4
- AC-9: Value sourcing 5
- AC-10: Value sourcing 6
- AC-11: Commands 10 and 11, Value sourcing 8, UI 1
- AC-12: UI 2 and 4
- AC-13: Value sourcing 7, UI 5
