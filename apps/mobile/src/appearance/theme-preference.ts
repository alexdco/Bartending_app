import type { Theme } from "@bartendingapp/shared";

/** The value React Native's Appearance.setColorScheme takes; "unspecified" follows the OS. */
export type AppearanceOverride = "light" | "dark" | "unspecified";

/** The account page's three way theme choice, in display order. */
export const THEME_OPTIONS: readonly Theme[] = ["system", "light", "dark"];

export function toAppearanceOverride(theme: Theme): AppearanceOverride {
  return theme === "system" ? "unspecified" : theme;
}
