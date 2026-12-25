import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "./FixedText";
import StarRating from "./StarRating";
import { uiTheme } from "../theme/uiTheme";

/** The farmer's stars on a small farmer card (in place of the place, decision 25/12). */
export default function FarmerStars({ average, count }: { average?: number | null; count?: number }) {
  const rated = !!count && average != null;
  return (
    <View style={styles.row}>
      <StarRating value={rated ? average : 0} size={13} emptyColor="#D1D5DB" />
      {rated ? (
        <Text style={styles.text} numberOfLines={1}>
          {average.toFixed(1)} ({count})
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  text: {
    fontSize: 12,
    fontWeight: "600",
    color: uiTheme.colors.muted,
    flexShrink: 1,
  },
});
