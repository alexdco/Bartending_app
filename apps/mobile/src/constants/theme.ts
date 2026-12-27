// Design tokens, sourced from packages/shared/src/tokens.ts (the single
// cross platform source of truth; see docs/design/design.md and spec 0003).

import { Platform } from "react-native";
import {
  colors as sharedColors,
  spacing as sharedSpacing,
  radii as sharedRadii,
  typeScale as sharedTypeScale,
  fonts as sharedFonts,
  type ColorTokens,
} from "@bartendingapp/shared";

export const Colors = sharedColors;
export type ThemeColor = keyof ColorTokens;

export type Panel = "nav" | "feature" | "empty";

/**
 * The fill of a dark panel, or null where the panel has no fill of its own.
 * Light gets the Emerald Speakeasy dark panels (forest nav, featured card,
 * moss empty state). Mobile dark keeps what it had before them: the top bar
 * on the page, a plain surface card, and no empty state panel.
 */
export function panelBackground(theme: "dark" | "light", panel: Panel): string | null {
  const tokens = sharedColors[theme];
  if (theme === "light") {
    return { nav: tokens.surfaceNav, feature: tokens.surfaceFeature, empty: tokens.surfaceEmpty }[
      panel
    ];
  }
  return { nav: tokens.bg, feature: tokens.surface, empty: null }[panel];
}

export const Spacing = sharedSpacing;
export const Radii = sharedRadii;
/** The shared scale plus the two mobile only display sizes (spec 0106). */
export const TypeScale = {
  // Fraunces needs 1.24 or the tails of g, p and y are clipped.
  /** The drink of the day's name on Home; see heroNameSize for long names. */
  hero: { size: 56, lineHeight: 1.24 },
  /** The title in a tab screen's top panel. */
  title: { size: 38, lineHeight: 1.24 },
  ...sharedTypeScale,
} as const;

/**
 * The one display face the app ships, loaded in the root layout. A static
 * semibold file, so text set in it must not ask for a weight: Android would
 * fake a bolder one. Scripts it has no letters for fall back to the system.
 */
export const DISPLAY_FONT = "Fraunces_600SemiBold";

export const Fonts = Platform.select({
  ios: {
    display: DISPLAY_FONT,
    body: sharedFonts.body,
    mono: "ui-monospace",
  },
  default: {
    display: DISPLAY_FONT,
    body: sharedFonts.body,
    mono: "monospace",
  },
});

/**
 * Compatibility shim for the pre-existing Expo scaffold screens
 * (src/app/index.tsx, explore.tsx, themed-text.tsx, themed-view.tsx),
 * which reference Colors.backgroundElement / Colors.backgroundSelected.
 * Not part of the new semantic token set; remove once those screens are
 * rebuilt against the real design system (Slice 1: recipe search and detail).
 */
export const LegacyColors = {
  light: {
    text: sharedColors.light.text,
    background: sharedColors.light.bg,
    backgroundElement: sharedColors.light.surface,
    backgroundSelected: sharedColors.light.surfaceSelected,
    textSecondary: sharedColors.light.textMuted,
  },
  dark: {
    text: sharedColors.dark.text,
    background: sharedColors.dark.bg,
    backgroundElement: sharedColors.dark.surface,
    backgroundSelected: sharedColors.dark.surfaceSelected,
    textSecondary: sharedColors.dark.textMuted,
  },
} as const;

export type LegacyThemeColor = keyof typeof LegacyColors.light & keyof typeof LegacyColors.dark;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
