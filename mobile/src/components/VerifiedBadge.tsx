import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";

const GREEN = "#15803d";

/** "Verified farmer" (or cooperative): a checked tick, with the words unless compact. */
export default function VerifiedBadge({
  compact = false,
  cooperative = false,
  style,
}: {
  compact?: boolean;
  cooperative?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  const label = t(cooperative ? "verifiedCooperative" : "verifiedFarmer");
  if (compact) {
    return (
      <Ionicons
        name="checkmark-circle"
        size={15}
        color={GREEN}
        accessibilityLabel={label}
        style={style as never}
      />
    );
  }
  return (
    <View style={[styles.badge, style]} accessibilityLabel={label}>
      <Ionicons name="shield-checkmark" size={14} color={GREEN} />
      <Text style={styles.text}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "#dcfce7",
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
    color: GREEN,
  },
});
