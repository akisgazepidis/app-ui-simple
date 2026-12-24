import React from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";
interface PriceBreakdownProps {
  productsTotal: number;
  /** The server's quote for the picked area; null until an area is picked. */
  shippingAmount: number | null;
  commissionAmount?: number;
}

/** Products + shipping (+ fee, when there is one) = total, shown before buying. */
export default function PriceBreakdown({
  productsTotal,
  shippingAmount,
  commissionAmount = 0,
}: PriceBreakdownProps) {
  const { t } = useLanguage();
  const known = shippingAmount != null;
  const total = productsTotal + (shippingAmount ?? 0) + commissionAmount;

  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Text style={styles.label}>{t("productsTotal")}</Text>
        <Text style={styles.value}>{productsTotal.toFixed(2)} €</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{t("shippingCost")}</Text>
        <Text style={[styles.value, !known && styles.pending]}>
          {known ? `${shippingAmount.toFixed(2)} €` : t("chooseDeliveryArea")}
        </Text>
      </View>
      {commissionAmount > 0 ? (
        <View style={styles.row}>
          <Text style={styles.label}>{t("serviceFee")}</Text>
          <Text style={styles.value}>{commissionAmount.toFixed(2)} €</Text>
        </View>
      ) : null}
      <View style={[styles.row, styles.totalRow]}>
        <Text style={styles.totalLabel}>{t("orderTotal")}</Text>
        <Text style={styles.totalValue}>{known ? `${total.toFixed(2)} €` : "—"}</Text>
      </View>
    </View>
  );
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
  pending: {
    color: uiTheme.colors.muted,
    fontWeight: "500",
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
