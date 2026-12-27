# Design system: Bartending App

**Spec**: [0003](../specs/0003-design-system-ui-foundation/index.md), rebranded by [0014](../specs/0014-green-charcoal-rebrand/index.md)
**Source**: proposed direction (dark, moody cocktail bar), confirmed by the engineer at spec time; palette replaced by a dark charcoal and green direction matching an engineer supplied reference (spec 0014); dark palette refreshed to "Emerald Speakeasy" from an engineer supplied brief and mockup (December 2026)

## Character

Emerald Speakeasy: a premium cocktail lounge with near black evergreen surfaces, restrained emerald controls, readable sage accents, and ivory type, so the warm cocktail photography stays the focal point. Avoid neon greens, heavy glows, and green body copy. The accent always carries a white label (`color.accentText`), so every primary button and selected chip reads as solid green with white text. Dark is the default and the primary experience; light is a complete, considered second theme, not an afterthought.

## Build mandate

- Dark is the primary experience. Every surface, component, and state is designed dark first; light is verified to hold up on its own, not just inverted math.
- One accent color (green) carries all emphasis: primary actions, focus rings, selected states. Do not introduce a second accent hue without updating this file.
- Deep, near black neutrals for dark surfaces (never pure `#000000`, which crushes shadow detail and photography); a warm off white for light surfaces (never pure `#ffffff`, which glares next to photography).
- Generous spacing and a confident type scale; this is a browsing and reading product (recipes, instructions), not a dense dashboard.
- Every token below is referenced by its semantic name in code, never a raw hex or pixel value. A missing token is called out in code as `// TODO: missing token: <what's needed>`, never invented inline.

## Tokens (values, both themes)

Token values live in code, generated from one shared source. This section is the human readable reference; the code is authoritative if the two ever drift.

**Source of truth**: `packages/shared/src/tokens.ts`
**Consumed by**: `apps/web` (as CSS custom properties + a generated Tailwind v4 `@theme` block) and `apps/mobile` (directly, via a `useTheme()` hook)

### Color

Semantic name, then its dark and light hex value. Every text/background pair listed under "Verified pairs" meets WCAG AA (4.5:1 normal text, 3:1 large text or UI boundaries); the automated test in `packages/shared/src/tokens.test.ts` (Build plan item 2) guards this on every change.

| Semantic token | Dark | Light | Role |
|---|---|---|---|
| `color.bg` | `#101612` | `#F7F6EF` | Page background (warm ivory in light) |
| `color.surface` | `#18231C` | `#FCFBF6` | Ordinary cards and dialogs (porcelain in light) |
| `color.surfaceElevated` | `#1E3025` | `#E8F0E6` | Menus, popovers, the mobile nav drawer (pale sage in light) |
| `color.surfaceControl` | `#18231C` | `#E6EEE5` | Pale sage in light: inputs, chips, segmented controls, secondary buttons |
| `color.surfaceSelected` | `#263B2D` | `#D9E6D7` | A selected, pressed, or hovered surface (e.g. an active chip, before the solid accent fill state) |
| `color.border` | `#647D6B` | `#64816C` | Interactive boundaries: inputs, chips, checkboxes, secondary buttons (meets 3:1) |
| `color.borderSubtle` | `#34483A` | `#B9CDBB` | Quiet decorative boundaries: cards, dividers, nav and footer rules |
| `color.borderHover` | `#78B990` | `#175A36` | A card or checkbox boundary under the pointer |
| `color.text` | `#F4F1E9` | `#173C29` | Primary text |
| `color.textMuted` | `#A9B7AD` | `#425A4B` | Secondary text, captions, placeholders |
| `color.accent` | `#237B48` | `#175A36` | Primary action background, active/selected accents (bottle green in light) |
| `color.accentHover` | `#1B663B` | `#12472A` | Primary action under the pointer; darker, not lighter, so white text keeps 4.5:1 |
| `color.accentText` | `#FFFFFF` | `#FFFFFF` | Text/icon rendered on top of `color.accent` |
| `color.accentSoft` | `#94B3A0` | `#175A36` | Sage in dark, forest green in light: links, small accent labels, the logo mark, star ratings |
| `color.focus` | `#78B990` | `#175A36` | Focus ring color (always the brighter, more visible accent step) |
| `color.danger` | `#F5716F` | `#C4362B` | Error text and error state borders |
| `color.dangerText` | `#2B0605` | `#FFFFFF` | Text/icon rendered on top of a danger colored surface |
| `color.surfaceNav` | `#18231C` | `#143D2A` | Dark panel: the nav bar and footer (deep forest in light) |
| `color.surfaceFeature` | `#1E3025` | `#244B35` | Dark panel: featured cards (Drink of the day) |
| `color.surfaceEmpty` | `#18231C` | `#315A40` | Dark panel: the pantry empty state (moss in light) |
| `color.inverseText` | `#F4F1E9` | `#F4F1E9` | Primary text on a dark panel (ivory) |
| `color.inverseTextMuted` | `#A9B7AD` | `#C5DAC8` | Supporting text on a dark panel |
| `color.inverseAccent` | `#94B3A0` | `#B9D1BE` | Links, small labels and icons on a dark panel (pale sage) |
| `color.inverseControl` | `#18231C` | `#244B35` | Chips and secondary controls on a dark panel |
| `color.inverseSelected` | `#263B2D` | `#2B5A40` | Selected and hover fills on a dark panel |
| `color.inverseBorder` | `#647D6B` | `#8FB09A` | Interactive boundaries on a dark panel (meets 3:1) |
| `color.inverseBorderSubtle` | `#34483A` | `#2E5A41` | Quiet boundaries on a dark panel |
| `color.inverseFocus` | `#78B990` | `#B9D1BE` | Focus ring on a dark panel |
| `color.inverseFill` | `#237B48` | `#237B48` | The selected fill on a dark panel (the active nav link) |
| `color.inverseFillHover` | `#1B663B` | `#1B663B` | `inverseFill` under the pointer |
| `color.backdropGlow` | `#1E3025` | `#D9E6D7` | The tinted start of the hero and sign in gradients |
| `color.backdropMid` | `#18231C` | `#F0F2E8` | The hero gradient's middle stop |

**Dark panels** (Emerald Speakeasy light): the nav bar, footer, featured cards and the pantry empty state are dark panels in both themes. Inside one, every page token points at its inverse partner, so text, chips, links, borders, hover, selected and focus all read on the dark fill with the same components. Web does this with the `surface-inverse` utility in `apps/web/src/app/globals.css`, paired with the panel's fill (`bg-surface-nav`, `bg-surface-feature`, `bg-surface-empty`). Mobile wraps the panel's contents in `InverseSurface` (`apps/mobile/src/hooks/use-theme.ts`), which makes `useTheme()` return `inverseColorTokens(theme)` from `tokens.ts`; the two mappings must stay in step. Menus and dialogs open outside the panel (a portal on web, a modal on mobile), so they keep the page tokens. In dark every inverse token equals its page partner, so dark is unchanged. On mobile the tab screens open with a forest panel and the tab bar floats as a dark pill (spec 0106); in dark both use the raised surface color.

**Verified pairs** (enforced by `packages/shared/src/tokens.test.ts`, run via `pnpm test`; values below are the actual computed ratios, not estimates):
- `color.text` on `color.bg` — both themes ≥ 4.5:1 (normal text)
- `color.text` on `color.surface` — both themes ≥ 4.5:1 (normal text)
- `color.textMuted` on `color.bg` — both themes ≥ 4.5:1 (normal text)
- `color.textMuted` on `color.surface` — both themes ≥ 4.5:1 (normal text)
- `color.accentText` on `color.accent` — both themes ≥ 4.5:1 (normal text)
- `color.dangerText` on `color.danger` — both themes ≥ 4.5:1 (normal text)
- `color.border` against `color.surface` — both themes ≥ 3:1 (UI boundary)
- `color.focus` against `color.surface` — both themes ≥ 3:1 (UI boundary)
- `color.accentText` on `color.accentHover`; `color.accentSoft`, `color.text`, and `color.textMuted` on the surfaces they sit on; `color.borderHover` and `color.focus` boundaries — see `verifiedContrastPairs` in `tokens.ts` for the full list

**Backdrops** (`globals.css`, built from the tokens above so the light theme stays neutral): `bg-hero-gradient` on the home welcome region (backdropGlow → backdropMid → bg, fading into the page) and `bg-auth-gradient` behind the account page (a radial backdropGlow glow).

### Typography

| Role | Typeface | Fallback stack | Notes |
|---|---|---|---|
| Display / heading | Fraunces (a warm, slightly serif display face, evokes bar signage without being a novelty font) | `Georgia, "Times New Roman", serif` | Loaded via `next/font/google` (web) and `expo-font` (mobile); `font-display: swap` |
| Body | Inter (a highly legible, widely available grotesque sans) | `ui-sans-serif, system-ui, -apple-system, sans-serif` | Loaded the same way; `font-display: swap` |

On mobile only Fraunces SemiBold is bundled (spec 0106); body text uses the system font. Mobile also has two larger heading sizes of its own, `hero` and `title`, in `apps/mobile/src/constants/theme.ts`.

Both faces are open source (SIL Open Font License), no licensing friction on either platform.

**Type scale** (semantic name, size / line height, mobile follows the same scale in density independent pixels):

| Token | Size | Line height | Use |
|---|---|---|---|
| `type.display` | 32px | 1.15 | Page hero / screen title |
| `type.heading` | 24px | 1.2 | Section heading |
| `type.subheading` | 18px | 1.3 | Card title, subsection heading |
| `type.body` | 16px | 1.5 | Default body text |
| `type.bodySmall` | 14px | 1.45 | Secondary text, captions |
| `type.label` | 13px | 1.3 | Button label, chip label, form label (uppercase tracking optional per component) |

### Spacing

A 4px base scale (matches the existing mobile scaffold's step sizes, kept and renamed to semantic tokens):

| Token | Value |
|---|---|
| `spacing.half` | 2px |
| `spacing.one` | 4px |
| `spacing.two` | 8px |
| `spacing.three` | 16px |
| `spacing.four` | 24px |
| `spacing.five` | 32px |
| `spacing.six` | 64px |

### Radii

| Token | Value | Use |
|---|---|---|
| `radius.small` | 6px | Chip, input, small control |
| `radius.medium` | 12px | Card, button |
| `radius.large` | 20px | Modal, sheet (future) |
| `radius.full` | 9999px | Pill / avatar |

### Avatar / badge

Introduced by spec 0018 (user profile and nav badge): a circular initials badge, `radius.full`, `color.accent` background with `color.accentText` label at `type.label` weight 600, used in the web nav's top right corner and the mobile header bar above the tab bar. A guest sees the same shape on a neutral (`color.surfaceSelected`) background with a person icon instead of initials, so guest and signed in states are visually distinct, not just textually.

| Token | Value |
|---|---|
| `avatarSize.web` | 32px |
| `avatarSize.mobile` | 28px (44×44 minimum tap target) |

### Brand art colors (icon only)

Introduced by spec 0057 (store listing and app icon). These colors live only in `assets/brand/mark.svg` and `mark-small.svg` and the files `pnpm icons` renders from them. They are not UI tokens, so never use them in components. The icon glass is a lighter green than `color.accent` on purpose: it needs at least 3:1 contrast on the dark tile, which the icon test checks.

| Use | Value |
|---|---|
| Glass (both marks) | `#2B8F4B` |
| Liquid | `#4CB86E` |
| Lime rind and segments | `#6DBE45` |
| Lime flesh | `#D9F0B8` |
| Rim line | `#101612` (dark `color.bg`), so it reads as a cut through the glass |
| Tile gradient | `#1E3025` (dark `color.surfaceElevated`) at the top to `#101612` (dark `color.bg`) at the bottom. Not `color.surfaceSelected`: the glass is only 2.94:1 on it, against 3.41:1 on `surfaceElevated` and 4.48:1 on `bg` |

The web header logo and the OG image draw the small mark's paths in `color.accent`, so the UI stays on its token.

## Component inventory

Built in this feature (Build plan items 6 and 7), each on both web (`apps/web/src/components/`) and mobile (`apps/mobile/src/components/`), each consuming only the tokens above. Radix Primitives is used where it adds real accessible behavior beyond a native element (Chip's toggle semantics); a plain native `<button>` is already fully accessible on its own, so Button does not wrap a Radix primitive, per Radix's own guidance.

| Component | Props | Web base | Mobile base | States |
|---|---|---|---|---|
| Button | `children`, `variant?: "primary" \| "secondary"`, native button/pressable props | Native `<button>`, focus ring via `:focus-visible` | `Pressable` + `StyleSheet`, `accessibilityRole="button"`, 44×44 minimum | default, hover (web only), pressed, focused, disabled |
| Text | `children`, `variant?`, `as?`, `muted?` (web) / `variant?`, `muted?` (mobile) | Semantic element per variant (`h1`–`h3`, `p`, `span`) styled from `type.*` tokens | `Text` styled from `type.*` tokens | variants matching the type scale roles, muted color option |
| Card | `children`, `selected?` | `<div>` with `color.surface`/`radius.large`/`color.border` | `View` with the same tokens | default, selected (`color.surfaceSelected`) |
| Chip | `children`, `selected?`, `onSelectedChange?`, `disabled?` | Radix `Toggle.Root`, `radius.full` | `Pressable`, `accessibilityRole="togglebutton"`, `radius.full`, 44 minimum height | default, selected (`data-state=on`, solid `color.accent` fill with `color.accentText` label), disabled |
| Input | `label`, `error?`, native input props | Native `<input>`, visible `<label>`, `color.border`/`color.focus`/`color.danger` | `TextInput`, visible `<Text>` label, same tokens, 44 minimum height | default, focused, invalid (`color.danger`), disabled |
| Spinner | `label?` (web) / `label?`, `size?` (mobile) | CSS `animate-spin` border using `color.accent`, `role="status"` | `ActivityIndicator` with `color.accent`, `accessibilityRole="progressbar"` | indeterminate only |
| EmptyState | `icon?`, `title`, `description?`, `action?` | Composed from `Text`, icon hidden from assistive tech | Same composition, native primitives | one variant, content driven |

## Theme mechanism

- **Web**: CSS custom properties on `:root` (dark values, the default including "no preference") overridden under `@media (prefers-color-scheme: light)`. No React component reads or branches on the active theme; see spec 0003's Key invariants.
- **Mobile**: a `useTheme()` hook wraps React Native's `Appearance` API, resolving to the shared module's `dark` or `light` token export; dark is used whenever `Appearance.getColorScheme()` reports `null` (no preference).

## Accessibility mandate

- Every interactive component has a visible focus indicator on web (`color.focus`, never `outline: none`) and a minimum 44×44pt (iOS) / 48×48dp (Android) touch target on mobile (`minHeight`/`minWidth: 44` plus `hitSlop` where the visual size is smaller).
- Every token pair listed under "Verified pairs" above is enforced by an automated test (`packages/shared/src/tokens.test.ts`); a future palette edit that breaks a pair fails that test before merge.
