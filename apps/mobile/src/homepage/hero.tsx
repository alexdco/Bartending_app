import { StyleSheet, View } from "react-native";

import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { goToTab } from "@/navigation/go-to-tab";

export function Hero() {
  return (
    <View style={styles.container}>
      <Text variant="display">What are you drinking tonight?</Text>
      <Text variant="body" muted>
        Drink ideas from your pantry, recommendations, and popular drinks by region.
      </Text>
      <Button onPress={() => goToTab("/search")}>Search recipes</Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
    padding: Spacing.four,
    alignItems: "flex-start",
  },
});
