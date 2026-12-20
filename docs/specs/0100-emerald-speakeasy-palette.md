# 0100 · Emerald Speakeasy palette

**Status**: Assumed
**Date**: 2026-12-20
**Authorized by**: alexdco, during the Emerald Speakeasy light mode revision

## Owed decision
The Emerald Speakeasy palette (scope feature 116) was built before any spec, and spec 0014 still describes the old charcoal and green palette. The light mode revision adds a further choice: how a light theme shows dark panels (a deep forest nav and footer, forest featured cards, a moss pantry empty state) without a second set of components, and how mobile, whose dark theme has no such panels, takes part.

## Assumption built on
- **Palette values**: the light theme takes the values in the Emerald Speakeasy light mode brief (deeper green revision): ivory page `#F7F6EF`, porcelain cards `#FCFBF6`, evergreen text `#173C29` and `#425A4B`, bottle green fills `#175A36` (hover `#12472A`), interactive borders `#64816C`, decorative borders `#B9CDBB`, sage selected and hover fills `#D9E6D7`. Dark keeps its current values. Danger colors stay as they were.
- **Dark panel tokens**: new semantic tokens in `packages/shared/src/tokens.ts`: `surfaceNav` `#143D2A`, `surfaceFeature` `#244B35`, `surfaceEmpty` `#315A40`, plus an inverse set for what sits on them (`inverseText`, `inverseTextMuted`, `inverseAccent`, `inverseControl`, `inverseSelected`, `inverseBorder`, `inverseBorderSubtle`, `inverseFocus`, `inverseFill`, `inverseFillHover`) and two backdrop stops (`backdropGlow`, `backdropMid`). Values the brief does not give were chosen to pass the contrast checks: `inverseControl` `#244B35`, `inverseSelected` `#2B5A40`, `inverseBorder` `#8FB09A`, `inverseBorderSubtle` `#2E5A41`, `inverseFill` `#237B48`. In dark every new token equals the page token it stands in for, so dark is unchanged.
- **One component set**: inside a dark panel the page tokens point at their inverse partners. Web does it with the `surface-inverse` utility in `apps/web/src/app/globals.css`; mobile wraps the panel's contents in `InverseSurface`, which makes `useTheme()` return `inverseColorTokens(theme)`. Menus and dialogs open outside the panel and keep the page tokens.
- **Menus and controls stay light**: `surfaceElevated` keeps its pale sage light value and now serves menus, popovers and the mobile nav drawer only; featured cards move to `surfaceFeature`.
- **Mobile**: mobile dark had no panels in these places (the top bar and tab bar sit on the page, the Drink of the day card is a plain surface card, the pantry empty state has no panel), so mobile shows the dark panels in light only (`panelBackground` in `apps/mobile/src/constants/theme.ts`).
- **Print**: the dark panels print white with the page's own text and boundaries (spec 0071 AC-7).

## Code area
- `packages/shared/src/tokens.ts`, `packages/shared/src/tokens.test.ts`
- `apps/web/scripts/generate-theme-css.mjs`, `apps/web/src/app/theme.generated.css`, `apps/web/src/app/theme.generated.test.ts`, `apps/web/src/app/globals.css`
- `apps/web/src/components/site-nav.tsx`, `apps/web/src/components/site-footer.tsx`, `apps/web/src/components/card.tsx`, `apps/web/src/pantry/pantry-page-client.tsx`
- `apps/mobile/src/hooks/use-theme.ts`, `apps/mobile/src/constants/theme.ts`, `apps/mobile/src/components/app-tabs.tsx`, `apps/mobile/src/homepage/drink-of-the-day-card.tsx`, `apps/mobile/src/app/pantry.tsx`
- `docs/design/design.md`

## Requirements
- Both themes in `packages/shared/src/tokens.ts` use the Emerald Speakeasy values, and the contrast tests pass in both themes: normal text 4.5:1, control boundaries and focus 3:1, including every token on every dark panel.
- The dark theme is unchanged, on web and on mobile.
- Light mode shows a deep forest nav and footer, a forest Drink of the day card, and a moss pantry empty state, on web and (top bar, tab bar, Drink of the day, pantry empty state) on mobile.
- Switching theme keeps application state, and no page or component is duplicated per theme.
- `docs/design/design.md` matches the tokens.

## Ratify
This decision was recorded during the build, not deliberated. Run `/architect emerald speakeasy palette` to deliberate and ratify it, and to supersede spec 0014. Until then it stays flagged as an owed decision; it does not block marking the feature `done`.
