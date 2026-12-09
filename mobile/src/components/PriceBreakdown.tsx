import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";
import type { Pricing } from "../hooks/usePricing";

interface PriceBreakdownProps {
  productsTotal: number;
  pricing: Pricing;
  /** Parcels in the purchase (one per farmer); fees are charged per parcel. */
  parcels?: number;
}

/** Products + shipping (+ fee, when there is one) = total, shown before buying. */
export default function PriceBreakdown({ productsTotal, pricing, parcels = 1 }: PriceBreakdownProps) {
  const { t } = useLanguage();
  const shipping = pricing.shippingAmount * parcels;
  const commission = pricing.commissionAmount * parcels;
  const total = productsTotal + shipping + commission;

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Text style={styles.label}>{t("productsTotal")}</Text>
        <Text style={styles.value}>{productsTotal.toFixed(2)} €</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>
          {t("shippingCost")}
          {parcels > 1 ? ` (${parcels} ${t("parcelsWord")})` : ""}
        </Text>
        <Text style={styles.value}>{shipping.toFixed(2)} €</Text>
      </View>
      {commission > 0 ? (
        <View style={styles.row}>
          <Text style={styles.label}>{t("serviceFee")}</Text>
          <Text style={styles.value}>{commission.toFixed(2)} €</Text>
        </View>
      ) : null}
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.totalLabel}>{t("orderTotal")}</Text>
        <Text style={styles.totalValue}>{total.toFixed(2)} €</Text>
      </View>
    </View>
  );
}

/** One-line summary for the purchase confirmation dialog. */
export function describeTotals(
  productsTotal: number,
  pricing: Pricing,
  t: (key: "productsTotal" | "shippingCost" | "serviceFee" | "orderTotal") => string
): string {
  const total = productsTotal + pricing.shippingAmount + pricing.commissionAmount;
  const lines = [
    `${t("productsTotal")}: ${productsTotal.toFixed(2)} €`,
    `${t("shippingCost")}: ${pricing.shippingAmount.toFixed(2)} €`,
  ];
  if (pricing.commissionAmount > 0) {
    lines.push(`${t("serviceFee")}: ${pricing.commissionAmount.toFixed(2)} €`);
  }
  lines.push(`${t("orderTotal")}: ${total.toFixed(2)} €`);
  return lines.join("\n");
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: uiTheme.colors.primarySoft,
    padding: 12,
    borderRadius: uiTheme.radius.control,
    marginTop: 6,
    gap: 6,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  value: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: "rgba(21, 128, 61, 0.2)",
    paddingTop: 8,
    marginTop: 2,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: "800",
    color: uiTheme.colors.primary,
  },
});
