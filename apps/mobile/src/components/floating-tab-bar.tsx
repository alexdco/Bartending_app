import { useEffect, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, View } from "react-native";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { TAB_BAR_HEIGHT, tabBarOffset } from "./tab-bar-space";

const ICONS: Readonly<Record<string, SymbolViewProps["name"]>> = {
  index: { ios: "house", android: "home", web: "home" },
  search: { ios: "magnifyingglass", android: "search", web: "search" },
  "my-bar": { ios: "wineglass", android: "liquor", web: "liquor" },
  saved: { ios: "heart", android: "favorite", web: "favorite" },
  menu: { ios: "square.grid.2x2", android: "grid_view", web: "grid_view" },
};

/** The bar would otherwise ride up over the results while someone types. */
function useKeyboardVisible(): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener("keyboardDidShow", () => setVisible(true));
    const hidden = Keyboard.addListener("keyboardDidHide", () => setVisible(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  return visible;
}

/**
 * The floating tab bar (spec 0106 AC-2): a dark pill over the page, one icon
 * and a permanent label per tab. Content scrolls behind it, so tab screens pad
 * their scroll content with useTabBarSpace().
 */
export function FloatingTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const theme = useTheme();
  const { bottom } = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();

  if (keyboardVisible) return null;

  const offset = tabBarOffset(bottom);

  return (
    <View style={[styles.anchor, { height: TAB_BAR_HEIGHT + offset + Spacing.five }]}>
      {/* Fades the page out behind the bar, so no row is cut in half by it. */}
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            experimental_backgroundImage: `linear-gradient(to top, ${theme.bg} 60%, ${theme.bg}00)`,
          },
        ]}
      />
      <View
        accessibilityRole="tablist"
        style={[
          styles.bar,
          {
            bottom: offset,
            backgroundColor: theme.surfaceNav,
            borderColor: theme.inverseBorderSubtle,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const selected = state.index === index;
          const label = descriptors[route.key]?.options.title ?? route.name;
          const color = selected ? theme.surfaceNav : theme.inverseTextMuted;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              accessibilityLabel={label}
              onPress={() => {
                const event = navigation.emit({
                  type: "tabPress",
                  target: route.key,
                  canPreventDefault: true,
                });
                if (!selected && !event.defaultPrevented) {
                  navigation.navigate(route.name, route.params);
                }
              }}
              style={(pressState) => [
                styles.tab,
                {
                  backgroundColor: selected ? theme.inverseAccent : "transparent",
                  opacity: pressState.pressed ? 0.85 : 1,
                },
              ]}
            >
              <SymbolView name={ICONS[route.name] ?? "circle"} size={24} tintColor={color} />
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                maxFontSizeMultiplier={1.2}
                style={[styles.label, { color }]}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: "box-none",
  },
  bar: {
    position: "absolute",
    left: 20,
    right: 20,
    height: TAB_BAR_HEIGHT,
    flexDirection: "row",
    gap: Spacing.half,
    padding: 5,
    borderRadius: Radii.full,
    borderWidth: 1,
    elevation: 6,
    shadowColor: "#101612",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 8 },
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.half,
    borderRadius: Radii.full,
    paddingHorizontal: Spacing.half,
  },
  label: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "600",
    textAlign: "center",
  },
});
