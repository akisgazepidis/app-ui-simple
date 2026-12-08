import React from "react";
import {
  StyleSheet,
  View,
} from "react-native";
import { formatDate } from "../utils/date";
import { Text } from "./FixedText";
import { useLanguage, type TranslationKey } from "../i18n/LanguageContext";
import type { BuyerOrder, FarmerSale } from "../types";
import { uiTheme } from "../theme/uiTheme";

type StatusInfo = { labelKey: TranslationKey; color: string };

const SHIPMENT_STATUS: Record<string, StatusInfo> = {
  PENDING_DROPOFF: { labelKey: "shipmentPendingDropoff", color: "#b45309" },
  DROPPED_OFF: { labelKey: "shipmentDroppedOff", color: "#2563eb" },
  OUT_FOR_DELIVERY: { labelKey: "shipmentOutForDelivery", color: "#2563eb" },
  DELIVERED: { labelKey: "shipmentDelivered", color: "#15803d" },
  ACCEPTED: { labelKey: "shipmentAccepted", color: "#15803d" },
  CANCELLED: { labelKey: "shipmentCancelled", color: "#6b7280" },
};

/** The order status wins when it says more than the shipment does. */
function getStatusInfo(order: BuyerOrder): StatusInfo {
  if (order.status === "DISPUTED") {
    return { labelKey: "orderDisputed", color: "#dc2626" };
  }
  if (order.status === "CANCELLED") {
    return SHIPMENT_STATUS.CANCELLED;
  }
  return (
    SHIPMENT_STATUS[order.shipment_status ?? "PENDING_DROPOFF"] ??
    SHIPMENT_STATUS.PENDING_DROPOFF
  );
}

const euro = (value: number | string) => `${Number(value).toFixed(2)} €`;

interface OrderCardProps {
  order: BuyerOrder | FarmerSale;
  /** "buyer" shows the farm, "farmer" shows who bought it. */
  perspective: "buyer" | "farmer";
}

export default function OrderCard({ order, perspective }: OrderCardProps) {
  const { t } = useLanguage();
  const status = getStatusInfo(order);
  const counterparty =
    perspective === "farmer" && "buyer_name" in order
      ? `${t("customer")}: ${order.buyer_business_name || order.buyer_name}`
      : order.farm_name;

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.productInfo}>
          <Text style={styles.productName}>{order.product_name}</Text>
          {order.variety ? (
            <Text style={styles.variety}>{order.variety}</Text>
          ) : null}
          <Text style={styles.counterparty}>{counterparty}</Text>
        </View>

        <View
          style={[styles.statusBadge, { backgroundColor: `${status.color}18` }]}
        >
          <Text style={[styles.statusText, { color: status.color }]}>
            {t(status.labelKey)}
          </Text>
        </View>
      </View>

      <View style={styles.detailsRow}>
        <View>
          <Text style={styles.detailLabel}>{t("quantity")}</Text>
          <Text style={styles.detailValue}>
            {Number(order.quantity_kg)} kg
          </Text>
        </View>

        <View>
          <Text style={styles.detailLabel}>{t("price")}</Text>
          <Text style={styles.detailValue}>
            {Number(order.unit_price_per_kg).toFixed(2)} €/kg
          </Text>
        </View>

        <View>
          <Text style={styles.detailLabel}>{t("total")}</Text>
          <Text style={styles.detailValue}>{euro(order.total_amount)}</Text>
        </View>
      </View>

      <Text style={styles.meta}>
        {t("productsTotal")} {euro(order.subtotal_amount)} • {t("shipping")}{" "}
        {euro(order.shipping_amount)}
      </Text>

      <Text style={styles.meta}>
        {formatDate(order.created_at)}
        {order.tracking_token
          ? ` • ${t("trackingCode")}: ${order.tracking_token}`
          : ""}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 14,
    gap: 10,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  productInfo: {
    flex: 1,
  },
  productName: {
    fontSize: 17,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  variety: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 1,
  },
  counterparty: {
    marginTop: 3,
    color: uiTheme.colors.muted,
  },
  statusBadge: {
    alignSelf: "flex-start",
    borderRadius: uiTheme.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "700",
  },
  detailsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  detailLabel: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  detailValue: {
    marginTop: 3,
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  meta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
});
