import { useEffect } from "react";
import { Appearance } from "react-native";

import { usePreferences } from "@/auth/use-preferences";
import { toAppearanceOverride } from "./theme-preference";

/**
 * Applies the stored theme (user_preferences.theme) app wide. Every screen
 * reads React Native's useColorScheme(), so overriding Appearance re-themes
 * the whole app at once. Until the preference loads, the OS scheme stays.
 */
export function useApplyThemePreference() {
  const { data: theme } = usePreferences();

  useEffect(() => {
    if (theme !== undefined) {
      Appearance.setColorScheme(toAppearanceOverride(theme));
    }
  }, [theme]);
}
