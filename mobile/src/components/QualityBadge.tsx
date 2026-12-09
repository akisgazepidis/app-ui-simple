import React from "react";
import { StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { qualityLabel } from "../utils/batchLabels";

/** Background for a lot's card by quality: the green of the quality boxes on
 * the farmer's profile, strongest for A and lightest for C. */
/** Grade C, the lightest grade tint (B is 0.2, A 0.36). */
export const GRADE_C_BACKGROUND = "rgba(21, 128, 61, 0.14)";

/** Behind a product picture on a lot card, whatever the grade. */
export const PRODUCT_COVER_BACKGROUND = "rgba(21, 128, 61, 0.08)";

export function gradeBackground(grade: string | null | undefined): string {
  switch (grade) {
    case "GRADE_A":
      return "rgba(21, 128, 61, 0.36)";
    case "GRADE_B":
      return "rgba(21, 128, 61, 0.2)";
    default:
      return GRADE_C_BACKGROUND;
  }
}

/** The quality letter (A / B / C), on no background of its own. */
export default function QualityBadge({
  grade,
  style,
}: {
  grade: string | null | undefined;
  style?: StyleProp<ViewStyle>;
}) {
  const { t } = useLanguage();
  if (!grade) return null;
  const letter = qualityLabel(grade);

  return (
    <View style={[styles.badge, style]} accessibilityLabel={`${t("quality")} ${letter}`}>
      <Text style={styles.letter}>{letter}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 28,
    height: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  letter: {
    fontSize: 18,
    fontWeight: "800",
    color: "#14532d",
  },
});
