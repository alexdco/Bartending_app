import { useState } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";

import { Radii } from "@/constants/theme";
import { RecipeImage } from "./recipe-image";

/**
 * A recipe photo in the arched frame (spec 0106 AC-5): a half circle on top,
 * small corners below. Size it with `style`. The width is measured because a
 * radius larger than the box scales every corner down, the bottom ones too.
 */
export function ArchImage({
  uri,
  style,
}: {
  readonly uri: string | null;
  readonly style?: StyleProp<ViewStyle>;
}) {
  const [width, setWidth] = useState(0);
  const arch = width > 0 ? width / 2 : Radii.full;

  return (
    <View
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
      style={[styles.frame, { borderTopLeftRadius: arch, borderTopRightRadius: arch }, style]}
    >
      <RecipeImage uri={uri} style={styles.image} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: "hidden",
    borderBottomLeftRadius: Radii.small,
    borderBottomRightRadius: Radii.small,
  },
  image: {
    width: "100%",
    height: "100%",
    borderRadius: 0,
  },
});
