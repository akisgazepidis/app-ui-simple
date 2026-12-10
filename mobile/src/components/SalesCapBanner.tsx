import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import type { VerificationInfo } from "../types";
import { uiTheme } from "../theme/uiTheme";

const euro = (value: string | number) =>
  `${Number(value).toLocaleString("el-GR", { maximumFractionDigits: 0 })} €`;

/** An unverified farmer's sales so far against the cap, with a way to verify. */
export default function SalesCapBanner({
  info,
  onVerify,
}: {
  info: VerificationInfo;
  onVerify?: () => void;
}) {
  const { t } = useLanguage();
  if (info.status === "VERIFIED" || !info.sales_limit) return null;

  const limit = Number(info.sales_limit);
  const sold = Number(info.sales_total);
  const share = limit > 0 ? Math.min(sold / limit, 1) : 1;
  const full = share >= 1;
  const near = share >= 0.8;
  const color = full ? "#b91c1c" : near ? "#b45309" : uiTheme.colors.primary;
  const pending = info.status === "PENDING_REVIEW";

  return (
    <View style={[styles.card, (full || near) && { borderColor: color }]}>
      <View style={styles.row}>
        <Ionicons name="shield-outline" size={20} color={color} />
        <Text style={styles.title}>
          {t(full ? "capReachedTitle" : "capTitle")}
        </Text>
      </View>
      <Text style={styles.body}>
        {t("capSold").replace("{sold}", euro(sold)).replace("{limit}", euro(limit))}
      </Text>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${share * 100}%`, backgroundColor: color }]} />
      </View>
      <Text style={styles.hint}>{t(pending ? "capPendingHint" : full ? "capReachedHint" : "capHint")}</Text>
      {onVerify && !pending ? (
        <Pressable style={styles.button} onPress={onVerify} accessibilityRole="button">
          <Text style={styles.buttonText}>{t("verifyAccount")}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: 8,
    padding: 14,
    borderRadius: uiTheme.radius.card,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.surface,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  body: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  track: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  fill: {
    height: "100%",
    borderRadius: 4,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: uiTheme.colors.muted,
  },
  button: {
    alignSelf: "flex-start",
    marginTop: 2,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primary,
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "700",
  },
});
