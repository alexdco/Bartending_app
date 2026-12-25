import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Chip } from "@/components/chip";
import { Spacing } from "@/constants/theme";
import { useDrinkFilter, useMocktailsOnly } from "./mocktails-context";

// The adult "Mocktails only" toggle at the top of Home: on, every recipe list
// shows only mocktail safe recipes; off, all drinks. Hidden in the under age
// mocktails only mode, which is always filtered and shows the plain badge
// instead (spec 0063 AC-3, AC-15). The age gate overlay covers the app until
// the age is confirmed, so outside that mode this is only reachable by adults.
export function DrinkFilterToggle() {
  const { t } = useTranslation();
  const mocktailsMode = useMocktailsOnly();
  const { drinkFilter, setDrinkFilter } = useDrinkFilter();

  if (mocktailsMode || drinkFilter === null) return null;

  return (
    <View style={styles.row}>
      <Chip
        selected={drinkFilter === "mocktails"}
        onSelectedChange={(selected) => setDrinkFilter(selected ? "mocktails" : "all")}
      >
        {t("mocktails.toggle")}
      </Chip>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
  },
});
