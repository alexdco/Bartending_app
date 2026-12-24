/**
 * Resolves the active theme's token set from the OS color scheme.
 * Dark is used whenever the OS reports no preference (spec 0003).
 */

import { createContext, createElement, useContext, type ReactNode } from "react";

import { Colors, LegacyColors } from "@/constants/theme";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { inverseColorTokens, type ColorTokens } from "@bartendingapp/shared";

function resolveScheme(scheme: ReturnType<typeof useColorScheme>): "dark" | "light" {
  return scheme === "light" ? "light" : "dark";
}

const InverseSurfaceContext = createContext(false);

/**
 * Marks its children as sitting on a dark panel (the top bar, a featured card,
 * the pantry empty state), so useTheme() inside returns the inverse tokens:
 * the mobile twin of web's surface-inverse utility. The panel's own fill is
 * set by the caller (see panelBackground in constants/theme.ts).
 */
export function InverseSurface({ children }: { children: ReactNode }) {
  return createElement(InverseSurfaceContext.Provider, { value: true }, children);
}

export function useThemeName(): "dark" | "light" {
  return resolveScheme(useColorScheme());
}

export function useTheme(): ColorTokens {
  const theme = Colors[useThemeName()];
  return useContext(InverseSurfaceContext) ? inverseColorTokens(theme) : theme;
}

/** @deprecated Compatibility shim for the pre-existing Expo scaffold screens. Use useTheme() in new code. */
export function useLegacyTheme() {
  const scheme = useColorScheme();
  return LegacyColors[resolveScheme(scheme)];
}
