import { Pressable, StyleSheet, TextInput, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";

import { Fonts, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";

/** The large search field on Search's dark panel (spec 0106 AC-7). */
export function SearchField({
  value,
  onChangeText,
}: {
  readonly value: string;
  readonly onChangeText: (value: string) => void;
}) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <View style={[styles.field, { borderColor: theme.accentSoft }]}>
      <SymbolView
        name={{ ios: "magnifyingglass", android: "search", web: "search" }}
        size={28}
        tintColor={theme.accentSoft}
      />
      <TextInput
        accessibilityLabel={t("search.inputLabel")}
        placeholder={t("search.inputPlaceholder")}
        placeholderTextColor={theme.textMuted}
        selectionColor={theme.accentSoft}
        autoCorrect={false}
        returnKeyType="search"
        value={value}
        onChangeText={onChangeText}
        style={[styles.input, { color: theme.text }]}
      />
      {value !== "" && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("search.clear")}
          onPress={() => onChangeText("")}
          style={styles.clear}
        >
          <SymbolView
            name={{ ios: "xmark", android: "close", web: "close" }}
            size={22}
            tintColor={theme.text}
          />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    minHeight: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    borderBottomWidth: 2,
  },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 56,
    paddingVertical: 0,
    fontFamily: Fonts?.display,
    fontSize: 24,
  },
  clear: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
