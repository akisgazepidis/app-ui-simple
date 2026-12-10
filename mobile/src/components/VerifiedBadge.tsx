import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";

const GREEN = "#15803d";

/** "Verified farmer": a checked tick, with the words unless compact. */
export default function VerifiedBadge({
  compact = false,
  style,
}: {
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  if (compact) {
    return (
      <Ionicons
        name="checkmark-circle"
        size={15}
        color={GREEN}
        accessibilityLabel={t("verifiedFarmer")}
        style={style as never}
      />
    );
  }
  return (
    <View style={[styles.badge, style]} accessibilityLabel={t("verifiedFarmer")}>
      <Ionicons name="shield-checkmark" size={14} color={GREEN} />
      <Text style={styles.text}>{t("verifiedFarmer")}</Text>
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
