# 0085. Web security headers: rationale

_The decision record behind [index.md](index.md): context, options, and why._

## Context

`apps/web/next.config.ts` only sets a cache header on self hosted fonts. There is no clickjacking protection (another site framing yours to trick clicks), no HSTS (telling browsers to always use HTTPS), no referrer policy, no `nosniff`, no permissions policy, and no CSP (scope feature 87, finding F-06). The site has sign in, Google and Apple linking, and account deletion, so framing and injected script are real risks.

Forces that shape the choice:

- **Pages are static.** Every route lives under `src/app/[locale]/`, with `generateStaticParams` per locale, and recipe pages are statically rendered for SEO (spec 0012). Anything that needs a value fresh on each request (a nonce, a random value per response that marks a script as allowed) turns every page dynamic.
- **Inline scripts exist and change.** The locale layout runs three inline `<head>` scripts before first paint (theme, age gate per spec 0037, drink filter per spec 0063). Next.js 16 also writes its own inline data scripts (`self.__next_f.push(...)`) on every page, with content that changes per page, so a fixed hash list cannot cover them. JSON-LD blocks are data, not script, and CSP does not block them.
- **The origin list is short and known.** No third party scripts: web Google and Apple sign in are full page redirects through Supabase (spec 0044, One Tap put off), fonts are self hosted (specs 0050 to 0052), and there is no Sentry or Vercel Analytics on web. Browsers talk to the Supabase project (REST, Auth, Storage, Edge Functions; no realtime), load images from TheCocktailDB and Supabase Storage (`REMOTE_IMAGE_PATTERNS`), load `blob:` previews of photos being uploaded, and, after consent (spec 0013), call PostHog at `NEXT_PUBLIC_POSTHOG_HOST`.
- **No raw user HTML is rendered.** `react-markdown` runs without `rehype-raw`, so user content is escaped. That lowers the value of a strict script rule here.
- **Vercel previews** add the Vercel Toolbar, which loads from `vercel.live`.
- **Browser features in use:** `navigator.share` and the clipboard (share buttons). No camera, microphone, or location APIs (shelf scan uses a file input).

## Options considered

### Option 1: Static headers in `next.config.ts`, CSP with `'self' 'unsafe-inline'` scripts

Every header, the CSP included, is built once by a pure function and returned from `next.config.ts` `headers()`. Scripts are allowed from the site's own origin plus inline. This is Next's documented approach when you don't use nonces.

**Pros**: pages stay static and cached on the CDN. One code path. Every other directive (`connect-src`, `img-src`, `frame-ancestors`, `object-src`, `base-uri`, `form-action`) still limits where data can go and blocks plugins, base tag hijacks, and form hijacks.
**Cons**: an injected inline `<script>` would still run, so the CSP is not an XSS backstop for script.

### Option 2: Nonce plus `strict-dynamic`, set in `proxy.ts`

A fresh nonce per request, put into the CSP header. Next attaches it to its own scripts, and the three head scripts read it from `x-nonce`.

**Pros**: the strongest script protection. Injected inline script is blocked.
**Cons**: every page must render dynamically, so recipe pages lose static generation and CDN caching. That means a slower first load, higher Vercel compute cost, and risk to the SEO work in spec 0012. The proxy matcher excludes `api` and `_next`, so headers there would need a second path.

### Option 3: Enforce the loose policy plus a strict report only trial

Enforce Option 1, and also send a second `Content-Security-Policy-Report-Only` built on experimental `experimental.sri` plus hashes of the three head scripts, to measure whether a strict policy could work later.

**Pros**: collects evidence for a stricter future without breaking anything.
**Cons**: depends on an experimental Next feature. Next's per page inline data scripts would likely flood the trial with reports. You'd have two policies to maintain.

## Rationale

The site is mostly static, SEO sensitive pages with no third party script and no raw user HTML. The main damage a nonce would stop (injected inline script) is already unlikely, while a nonce's cost (every page dynamic, CDN caching lost) is certain and lands on the pages that matter most for search. The real exposure on this site is framing of the account pages and data leaving to unknown origins. Fixed headers and the non script directives cover both with no rendering change.

`next.config.ts` beats `proxy.ts` because the proxy matcher deliberately skips `api`, `_next`, and files with extensions, while `headers()` applies to every response, static ones included, and costs nothing per request.

Decisions made inside this design (pick, why, runner up):

- **`report-uri` only, no `report-to`.** Firefox and Safari implement only `report-uri`, and Chrome still honors it. `report-to` needs a `Reporting-Endpoints` header, and when both exist Chrome ignores `report-uri`. Runner up: add `Reporting-Endpoints` with an absolute URL later.
- **`style-src 'self' 'unsafe-inline'`.** React `style={...}` attributes and Next's injected styles need it. Style injection is a much smaller risk than script injection. Runner up: `style-src-attr` plus nonces, which is ruled out with nonces.
- **The mode is a code constant, not an env var.** You chose a reviewed one line PR, so the flip lives in git history and can't drift between environments.
- **`upgrade-insecure-requests` only when enforced.** Browsers ignore it in report only mode and print a warning.
- **The PostHog assets host is derived, not configured.** `posthog-js` loads its remote config and lazy extensions from the `<region>-assets` sibling host. A custom reverse proxy host (if one is added later) is used as is.
- **URLs are logged with the query string stripped.** Signed Storage URLs (spec 0067) carry tokens in the query.

