# 0071. Share and print a recipe: rationale

## Context

Scope feature 94 (N-02) asks for a recipe to be shareable from web and mobile, printable without site chrome, and previewed with the drink's image when the link is pasted into a chat. The recipe page (`apps/web/src/app/[locale]/recipes/[slug]/page.tsx`) is server rendered and public. It already sets `og:image` to the raw drink photo when there is one, and falls back to the site wide brand card (spec 0037) when there isn't.

Forces that shaped this:
- Photos are square (TheCocktailDB hotlinks, and our bucket's 1000px hero per spec 0041), while link previews are 1.91:1, so chat apps crop them unpredictably. Some user submitted recipes (spec 0064) have no photo at all.
- Our bucket stores WebP. The `next/og` renderer can't draw WebP, so any generated card has to convert.
- The share card renderer has no Devanagari or CJK fonts, which is why `hi`, `ja`, `ko`, and `zh` already share the English site card (`SHARE_IMAGE_LOCALE`).
- Mobile has no notion of the web origin today. A share from the app needs one, and dev or preview builds shouldn't share production links by accident.
- The recipe page lets people change units and servings. A printed card should match what they set up.
- Project rules: shared non UI logic lives once in `packages/shared`, every string goes through i18n in every locale, and no new tool where the stack already covers it.

## Options considered

### Option 1: Minimal: links and the browser's own print

A share button that only copies the link (web) or opens the RN share sheet (mobile). Keep the raw photo as `og:image`. No print stylesheet; users print the page as it is.

**Pros**: smallest change, no image generation cost.
**Cons**: phones lose the native sheet on web, prints include nav and comments (fails the "done when"), previews crop square photos and show nothing for photoless recipes.

### Option 2: Feature detected share, CSS print card, generated per recipe card (chosen)

`navigator.share` when present, else clipboard copy. RN `Share` on mobile. A print stylesheet plus a Print icon. A `next/og` route renders a branded card per recipe and locale, cached a day.

**Pros**: meets every "done when" line, consistent crop and branding, works without a photo, no new services, reuses the existing site card's fonts, tokens, and locale mapping.
**Cons**: image generation cost and a `sharp` dependency, and print rules spread across shared components.

### Option 3: Server rendered print view and mobile print through `expo-print`

A dedicated `/recipes/[slug]/print` route rendering a print layout, plus `expo-print` on mobile turning an HTML template into the OS print dialog.

**Pros**: the print layout is isolated from the screen layout, and mobile users can print natively.
**Cons**: a second route can't see the on screen unit and servings state without passing it through the URL, a second HTML template has to be kept in sync with the web card, and it adds a new native module and a new EAS build.

## Rationale

Option 2 is the smallest design that meets all three "done when" lines. Capability detection beats device sniffing because it's honest (desktop Safari really has a share sheet) and never breaks on a new browser. CSS print wins over a print route because the engineer wants the printout to match the on screen measures, and only the live page has that state. A generated card wins over the raw photo because of the square to 1.91:1 crop and the photoless recipes. Its cost stays bounded by the one day cache and by chat apps' own caching. Mobile print was declined to avoid a second template and a native dependency for a rare action. `EXPO_PUBLIC_SITE_URL` over a hardcoded constant keeps dev and preview builds from sharing production links, and lets the icon hide cleanly when it isn't configured.

Decided at write time (not asked): converting WebP with `sharp` (runner up: rendering the card from the 400px `-card.webp` through Next's image optimizer, which is hacky and still WebP aware); the 3 second photo timeout; the per OS RN `Share` payload; and the `recipe-share-actions.tsx` / `recipe-share-button.tsx` file names within the existing `recipes/` feature folders.
