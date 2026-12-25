import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./FixedText";
import { uiTheme } from "../theme/uiTheme";

/** The red counter on an icon (cart items, orders to hand over). Hidden at 0. */
export default function CountBadge({ count, style }: { count: number; style?: StyleProp<ViewStyle> }) {
  if (count <= 0) return null;
  return (
    <View style={[styles.badge, style]} pointerEvents="none">
      <Text style={styles.text}>{count > 99 ? "99+" : count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: "#dc2626",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: uiTheme.colors.background,
  },
  text: {
    color: "#ffffff",
    fontSize: 11,
    fontWeight: "800",
  },
});
