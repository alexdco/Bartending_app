import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Spacing } from "@/constants/theme";

export const TAB_BAR_HEIGHT = 68;

/** The gap between the floating bar and the bottom system bar (or screen edge). */
export const tabBarOffset = (bottomInset: number): number => Math.max(bottomInset, Spacing.two) + 4;

/**
 * The bottom padding a tab screen's scroll content needs, so its last row
 * clears the floating tab bar (spec 0106 AC-2).
 */
export function useTabBarSpace(): number {
  const { bottom } = useSafeAreaInsets();
  return TAB_BAR_HEIGHT + tabBarOffset(bottom) + Spacing.four;
}
