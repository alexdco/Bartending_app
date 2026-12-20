# 0085. Web security headers with a report only Content Security Policy

**Date**: 2026-12-20
**Status**: In Progress

## Summary

The web app sends no security headers today, even though it has sign in and account deletion. This spec adds six fixed headers (HTTPS only, no MIME sniffing, no framing, a referrer rule, a browser features rule, and window isolation) plus a Content Security Policy (CSP, a list of the places a page may load scripts, images, and data from). The CSP starts in report only mode: browsers report what it would block without blocking anything, to a small log endpoint. After 7 clean days in production, a one line PR switches it to enforce.

Context, options considered, and rationale: [rationale.md](rationale.md). Verify steps: [verify.md](verify.md).

## Requirements

**User stories**:
- As a signed in user, I want the site to refuse to be framed by other sites so that nobody can trick me into clicking "Delete account".
- As the maintainer, I want to see what a CSP would block before it blocks anything, so that hardening never breaks the age gate, sign in, or photos.

**Acceptance criteria**:
- **AC-1**: Every response (pages, `/api/*`, `/_next/*`, static files) carries `Strict-Transport-Security: max-age=63072000; includeSubDomains`. No `preload`.
- **AC-2**: Every response carries `X-Content-Type-Options: nosniff`.
- **AC-3**: Every response carries `X-Frame-Options: DENY`, and the CSP includes `frame-ancestors 'none'`. (Browsers ignore `frame-ancestors` in report only mode, so `X-Frame-Options` is the real framing block until enforcement.)
- **AC-4**: Every response carries `Referrer-Policy: strict-origin-when-cross-origin`.
- **AC-5**: Every response carries exactly `Permissions-Policy: accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=(), browsing-topics=(), fullscreen=(self), web-share=(self), clipboard-write=(self)`. The share button still opens the share sheet or copies the link.
- **AC-6**: Every response carries `Cross-Origin-Opener-Policy: same-origin`. No `Cross-Origin-Embedder-Policy` is sent.
- **AC-7**: While `CSP_MODE` is `report-only`, every response carries `Content-Security-Policy-Report-Only` (and no `Content-Security-Policy`), with the production directive set in *Feature design*. The Supabase origin comes from `NEXT_PUBLIC_SUPABASE_URL` and the image hosts from `REMOTE_IMAGE_PATTERNS`. Nothing is hardcoded twice.
- **AC-8**: When `NEXT_PUBLIC_POSTHOG_HOST` is set, its origin is in `connect-src`. If it is PostHog cloud (`us.i.posthog.com`, `eu.i.posthog.com`, or the legacy `app.posthog.com`, treated as US), the matching assets host (`us-assets.i.posthog.com` / `eu-assets.i.posthog.com`) is in both `script-src` and `connect-src`. For any other host (a reverse proxy), that host itself is also in `script-src`. When it is unset, no PostHog origin appears.
- **AC-9**: Only when `VERCEL_ENV` is `preview`, the CSP adds the Vercel Toolbar origins (see *Feature design*). A production build never contains `vercel.live`.
- **AC-10**: In `next dev` (`NODE_ENV=development`) the CSP is always report only, whatever `CSP_MODE` says, and adds `'unsafe-eval'` to `script-src` and `ws:` to `connect-src` for hot reload.
- **AC-11**: `POST /api/csp-report` always answers `204` with no body. A `Content-Length` over 8192 bytes, or a body over 8192 bytes once read, is dropped without logging. A malformed body, a body of any type other than `application/csp-report` or `application/json` (so `application/reports+json` too), or a report with no `document-uri` is dropped. A report whose `blocked-uri` or `source-file` starts with `chrome-extension:`, `moz-extension:`, `safari-extension:`, or `safari-web-extension:` is dropped. Anything else is logged as exactly one JSON line (`event: "csp_violation"`), with query strings and fragments stripped from every URL.
- **AC-12**: With the CSP in report only mode on a deployment, these flows produce zero `csp_violation` log lines and no CSP console errors: home, search, recipe detail (with JSON-LD and a Supabase hero image), the age gate on first visit, the theme switch, the Mocktails only filter, guest pantry, drink ideas (the Edge Function call), a comment or submission photo preview (`blob:`), sharing a recipe, the recipe card route, Google and Apple sign in round trips to `/auth/callback`, email sign in and password reset, the account page, an admin page, and PostHog events after analytics consent (preview and production must have `NEXT_PUBLIC_POSTHOG_KEY` and `NEXT_PUBLIC_POSTHOG_HOST` set for this walk).
- **AC-13**: After 7 consecutive days in production with no `csp_violation` lines traced to the site's own pages, a reviewed PR sets `CSP_MODE` to `enforce`. From then on the header is `Content-Security-Policy` (no report only header), it adds `upgrade-insecure-requests`, and the AC-12 flows still work.

## Decision

**Chosen option**: Option 1: static headers in `next.config.ts`, CSP with `'self' 'unsafe-inline'` scripts.

Send the six fixed headers and a report only CSP from one pure builder wired into `next.config.ts`, log reports through a guarded `/api/csp-report` route, and enforce after 7 clean days by changing one constant.

**Implementation skills**: `nextjs-app-router-patterns` (`wshobson/agents`, `.agents/skills/nextjs-app-router-patterns/`) · `vitest` (`antfu/skills`, `.agents/skills/vitest/`)

## Feature design

**Data model sketch**: none. No schema change. Reports go to Vercel logs only.

**Files** (folder by feature, `apps/web/src/security/`):
- `csp-mode.ts`: `export const CSP_MODE: CspMode = "report-only";` with `type CspMode = "report-only" | "enforce"`.
- `security-headers.ts`: pure `buildSecurityHeaders(input: SecurityHeadersInput): readonly { readonly key: string; readonly value: string }[]` and `buildContentSecurityPolicy(input): string`, plus `posthogOrigins(host: string | undefined): readonly string[]`. No `process.env` reads inside. All inputs are passed in.
- `csp-report.ts`: pure `parseCspReport(body: string): CspViolationLog | null` and `isExtensionNoise(...)`, plus `stripQuery(url)`.
- `apps/web/src/app/api/csp-report/route.ts`: the thin POST handler (side effects at the edge: reads the body, writes the log line).
- `apps/web/next.config.ts`: adds `{ source: "/:path*", headers: buildSecurityHeaders({...from process.env}) }` next to the existing font cache entry (Next merges both on matching paths; only `Cache-Control` is unique to the font entry). It imports the builder by relative path (`./src/security/security-headers`), like the existing image patterns import. So the builder and everything it imports must avoid the `@/` alias and `server-only`. It reads `process.env` directly and never imports `src/lib/supabase-env.ts`. A missing `NEXT_PUBLIC_SUPABASE_URL` throws at config load (the build fails). Vitest tests the builder with explicit inputs instead.

**`SecurityHeadersInput`**: `{ mode: CspMode; isDev: boolean; isPreview: boolean; supabaseUrl: string; posthogHost: string | undefined; imageHosts: readonly string[] }`. The effective mode is `isDev ? "report-only" : mode`.

**CSP directive set (production, report only)**, with `<supabase>` = origin of `NEXT_PUBLIC_SUPABASE_URL`, `<ph-api>` = origin of `NEXT_PUBLIC_POSTHOG_HOST`, `<ph-assets>` = derived assets origin:

| Directive | Value |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self' 'unsafe-inline' <ph-assets>` |
| `style-src` | `'self' 'unsafe-inline'` |
| `img-src` | `'self' data: blob:` plus the union of `<supabase>` and every `REMOTE_IMAGE_PATTERNS` host, deduplicated (the patterns hardcode the production Supabase host, so a preview on another project gets both) |
| `font-src` | `'self'` |
| `connect-src` | `'self' <supabase> <ph-api> <ph-assets>` |
| `frame-src` | `'none'` |
| `object-src` | `'none'` |
| `base-uri` | `'self'` |
| `form-action` | `'self'` |
| `frame-ancestors` | `'none'` |
| `report-uri` | `/api/csp-report` |
| `upgrade-insecure-requests` | only when the effective mode is `enforce` |

Additions:
- **Preview** (`VERCEL_ENV=preview`), the Vercel Toolbar set as of my knowledge (confirm against Vercel's toolbar CSP doc when building): `script-src https://vercel.live`, `connect-src https://vercel.live wss://ws-us3.pusher.com`, `img-src https://vercel.live https://vercel.com`, `style-src https://vercel.live`, `font-src https://vercel.live https://assets.vercel.com`, `frame-src https://vercel.live` (replacing `'none'`).
- **Dev**: `script-src 'unsafe-eval'`, `connect-src ws: wss:`, plus whatever a `next dev` run reports in task 2 (for example, `worker-src blob:` for Turbopack). Record the exact final list in the builder's test. Dev is always report only, so a missed extra only adds console noise.
- `worker-src`, `manifest-src`, and `media-src` are not set on purpose, so they fall back to `default-src 'self'`.

**API surface**:

| Endpoint | Method | Key inputs | Key outputs | Auth | Key errors |
|---|---|---|---|---|---|
| `/api/csp-report` (Node runtime) | POST | body `{"csp-report": {...}}`, `Content-Type: application/csp-report` or `application/json`, max 8192 bytes. The handler checks `Content-Length` first, then reads `await request.text()` and checks its UTF-8 byte length (the header can be missing or wrong), then runs `JSON.parse` (`request.json()` rejects `application/csp-report`) | `204`, empty body, always | none (public sink) | none surfaced. Oversized, malformed, and noise reports are dropped silently. Other methods get Next's default `405` |

**Log line** (one `console.warn` per kept report, no sampling): `{ "event": "csp_violation", "disposition": string, "directive": string, "blocked": string, "document": string, "source": string | null, "line": number | null }`.

**Value sourcing**:

| Action | Value produced / displayed | Source |
|---|---|---|
| Header builder | Supabase origin | `new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin`, read in `next.config.ts` |
| Header builder | Image hosts | unique `hostname`s of `REMOTE_IMAGE_PATTERNS` (`src/lib/remote-image-patterns.ts`), prefixed `https://` |
| Header builder | PostHog API origin | origin of `process.env.NEXT_PUBLIC_POSTHOG_HOST`. Absent when unset or empty |
| Header builder | PostHog assets origin | derived: hostname `us.i.posthog.com` → `https://us-assets.i.posthog.com`, `eu.i.posthog.com` → `https://eu-assets.i.posthog.com`, any other host → none |
| Header builder | Preview flag | `process.env.VERCEL_ENV === "preview"` (set by Vercel at build) |
| Header builder | Dev flag | `process.env.NODE_ENV === "development"` |
| Header builder | Header name | effective mode: `report-only` → `Content-Security-Policy-Report-Only`, `enforce` → `Content-Security-Policy` |
| Header builder | Mode | `CSP_MODE` constant in `src/security/csp-mode.ts` |
| Report route | `disposition` | `csp-report.disposition`, else `"report"` |
| Report route | `directive` | `csp-report["effective-directive"]`, else `["violated-directive"]` |
| Report route | `blocked` | `csp-report["blocked-uri"]`, query and fragment stripped (keeps keywords like `inline`, `eval`) |
| Report route | `document` | `csp-report["document-uri"]`, query and fragment stripped. A report without it is dropped |
| Report route | `source`, `line` | `csp-report["source-file"]` (stripped), `["line-number"]`, else `null` |
| Report route | size limit | constant `8192` in `csp-report.ts` |

**Key invariants**:
- Production builds never contain `vercel.live`, `'unsafe-eval'`, or `ws:`.
- Exactly one of `Content-Security-Policy` / `Content-Security-Policy-Report-Only` is sent.
- `REMOTE_IMAGE_PATTERNS` stays the single list for image hosts (`next/image`, the card route allowlist from spec 0071, and now `img-src`). Adding a host there updates the CSP too.
- A new browser side origin (a script, API, or image host) must be added to the builder. Otherwise enforcement will break it.

**Security model**: headers are public and the same for everyone. `/api/csp-report` is an unauthenticated write only sink. It never echoes input, never touches the database, and never logs query strings (signed Storage tokens). Volume is bounded by the 8 KB cap and Vercel's log limits. No compliance scope beyond the existing privacy policy (no new personal data: no IPs or user ids are logged).

**Configuration required**: no new env vars. Reads the existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_POSTHOG_HOST`, plus `VERCEL_ENV` and `NODE_ENV`, which are set automatically. Headers are computed at build time, so changing any of these needs a rebuild and redeploy.

**Critical test scenarios** (vitest, beside the source):
- `security-headers.test.ts`: production input yields every fixed header value exactly, verifies **AC-1** to **AC-6**. The report only header name, the directive table, and no `upgrade-insecure-requests`, verify **AC-7**. `enforce` swaps the header name and adds `upgrade-insecure-requests`, verifies **AC-13**.
- `posthogOrigins`: US, EU, a custom host, and unset, verifies **AC-8**.
- Preview on vs off, with `vercel.live` absent on production, verifies **AC-9**. Dev with `enforce` still yields report only plus `'unsafe-eval'` and `ws:`, verifies **AC-10**.
- `csp-report.test.ts` and `route.test.ts`: a valid report logs one line with the query stripped. A `chrome-extension:` source is dropped. Malformed JSON is dropped. `Content-Length: 9000` gives `204` with no log. All return `204`, verifies **AC-11**.
- Manual (`/check verify`): `curl -I` of `/en`, `/en/recipes/<slug>`, `/api/csp-report` (HEAD may give 405 but still shows the headers), and a `/_next/static/...` file, verifies **AC-1** to **AC-7**. Walk the AC-12 flows on a preview, then production, with DevTools open, verifies **AC-12**.

## Build plan

Tracer Bullet: the first slice runs the whole thread (builder → `next.config.ts` → browser → report route → Vercel log) with the production policy, then later slices thicken it for each environment and finally enforce.

1. **Thread**: first, confirm which responses get `next.config.ts` headers. Deploy a preview with a single placeholder header, then `curl -I` `/`, `/en`, `/api/csp-report`, and one `/_next/static/...` file. If the proxy's `/` redirect has none, record that here (Vercel's own HSTS covers it) and narrow AC-1 to AC-7 to say so. Then build `csp-mode.ts`, `security-headers.ts` (fixed headers plus the production CSP with Supabase and image hosts), wiring in `next.config.ts`, `csp-report.ts` plus `/api/csp-report/route.ts` with the size cap, noise filter, and query stripping, and their tests. Deploy a preview, `curl -I` a page, and trigger one violation (for example, an inline `fetch` to a disallowed origin from DevTools) to see the log line. Satisfies **AC-1**, **AC-2**, **AC-3**, **AC-4**, **AC-5**, **AC-6**, **AC-7**, **AC-11**
2. **Thicken for environments**: `posthogOrigins` derivation, the preview Vercel Toolbar set, and the dev extras with their tests. Satisfies **AC-8**, **AC-9**, **AC-10**
3. **Prove report only is clean**: walk the AC-12 flows on a preview and on production, fix any violation from the site's own pages in the builder, and start the 7 day window on the production deploy date. The daily check: Vercel dashboard, Logs, filter on `csp_violation`, grouped by `directive` and `blocked`. Every line counts as "own pages" (noise is dropped before logging, and every logged report carries a `document`). A line is cleared only by fixing it or by triaging it in the enforce PR. Satisfies **AC-12**
4. **Enforce** (after 7 clean days): a one line PR setting `CSP_MODE = "enforce"`, listing any triaged report lines in its description, then walk the AC-12 flows again on production. Satisfies **AC-13**

## Migration plan

**Strategy**: switched by a constant (report only first, then enforce).
**Phases**: 1) ship the fixed headers enforced plus the CSP report only (tasks 1 to 3). 2) After 7 clean days, flip `CSP_MODE` (task 4).
**Rollback**: revert the one line enforce commit to go back to report only. Revert the `next.config.ts` entry to remove all headers. The HSTS cache in browsers persists for its `max-age` regardless (acceptable: the site is HTTPS only on Vercel).
**Risks**: a missed origin breaks a flow after enforcement (mitigated by AC-12 and the 7 day window). The fixed headers apply immediately, but nothing in the app frames itself, opens popups that talk back, or uses the denied browser features.

## Consequences

**Positive**:
- Clickjacking of sign in and account deletion is blocked from day one.
- Once enforced, data can only go to the allowed origins (`connect-src`, `img-src`), and plugins, `<base>` hijacks, and off site form posts are blocked.
- Recipe pages stay static and CDN cached. No per request cost.

**Negative / tradeoffs**:
- `'unsafe-inline'` scripts mean the CSP does not stop injected inline script. Escaping user content stays the real XSS defense, and adding `rehype-raw` or any raw HTML rendering later would need this spec revisited.
- Every new browser side origin (a new analytics tool, a CDN, Sentry on web, Google One Tap) now needs a builder change, or it breaks once enforced.
- `Cross-Origin-Opener-Policy: same-origin` breaks popup based flows. Google One Tap or a popup OAuth would need `same-origin-allow-popups`.
- `camera=()` blocks a future in browser camera capture (`getUserMedia`) until the policy is edited.
- `includeSubDomains` forces HTTPS on every subdomain for 2 years.
- Report logs pick up noise that the extension filter doesn't catch (other injected scripts). Triage takes some judgment.
- `/api/csp-report` is a public POST. The 8 KB cap bounds each log line, but a flood still costs function calls. Vercel firewall rate limits are the real control if that ever happens.
- Running `next start` locally in enforce mode against an http Supabase URL breaks, because of `upgrade-insecure-requests`. Use `next dev`, which is always report only.

**Neutral**:
- `next.config.ts` gains a second `headers()` entry, and `REMOTE_IMAGE_PATTERNS` gains a third consumer.

## Follow-up

- [ ] `/sync`: add an `apps/web/AGENTS.md` convention line: any new browser side origin goes into `src/security/security-headers.ts` (images through `REMOTE_IMAGE_PATTERNS`).
- [ ] Revisit a strict CSP (nonce, or the SRI trial from Option 3) if the site ever renders raw user HTML or adds third party script.
- [ ] HSTS `preload` was deliberately left out. Revisit once the production domain and all its subdomains are settled.
