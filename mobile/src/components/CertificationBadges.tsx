import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { CERTIFICATIONS, CERTIFICATION_STYLE } from "../data/certifications";
import type { Certification } from "../types";

/** Small coloured pills for a product's certifications; nothing when there are none. */
export default function CertificationBadges({
  codes,
  style,
}: {
  codes?: readonly string[] | null;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  const shown = CERTIFICATIONS.filter((code) => codes?.includes(code));
  if (shown.length === 0) return null;

  return (
    <View style={[styles.row, style]}>
      {shown.map((code: Certification) => {
        const look = CERTIFICATION_STYLE[code];
        return (
          <View key={code} style={[styles.pill, { backgroundColor: look.background }]}>
            <Text style={[styles.text, { color: look.color }]}>{t(look.label)}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  pill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  text: {
    fontSize: 11,
    fontWeight: "700",
  },
});
