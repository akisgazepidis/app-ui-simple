import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";

const BLUE = "#1d4ed8";

/** "Cooperative": the seller is a cooperative or producer organisation.
 * Compact: just the icon, for tight rows such as harvest cards. */
export default function CooperativeBadge({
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
        name="people"
        size={15}
        color={BLUE}
        accessibilityLabel={t("cooperative")}
        style={style as never}
      />
    );
  }
  return (
    <View style={[styles.badge, style]} accessibilityLabel={t("cooperative")}>
      <Ionicons name="people" size={14} color={BLUE} />
      <Text style={styles.text}>{t("cooperative")}</Text>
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
    backgroundColor: "#dbeafe",
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
    color: BLUE,
  },
});
