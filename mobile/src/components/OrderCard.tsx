import React from "react";
import {
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { formatDate } from "../utils/date";
import { batchQualityText, harvestLabel } from "../utils/batchLabels";
import CourierPoint from "./CourierPoint";
import { ProductIcon } from "./ProductIcon";
import StarRating from "./StarRating";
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
  /** Buyer only: rate the farmer once the order has arrived. */
  onRate?: (order: BuyerOrder, stars: number) => void;
  /** Farmer: show the pickup QR to the courier. */
  onHandToCourier?: (sale: FarmerSale) => void;
  /** Buyer: scan the courier's delivery QR. */
  onScanDelivery?: (order: BuyerOrder) => void;
  /** Buyer: something is wrong with the order (on its way or delivered). */
  onReportProblem?: (order: BuyerOrder) => void;
}

const IN_TRANSIT_SHIPMENTS = new Set(["DROPPED_OFF", "OUT_FOR_DELIVERY", "DELIVERED"]);

const RATEABLE_STATUSES = new Set(["DELIVERED", "COMPLETED"]);

export default function OrderCard({
  order,
  perspective,
  onRate,
  onHandToCourier,
  onScanDelivery,
  onReportProblem,
}: OrderCardProps) {
  const { t } = useLanguage();
  const status = getStatusInfo(order);
  const canRate =
    perspective === "buyer" && !!onRate && RATEABLE_STATUSES.has(order.status);
  const isOpen = order.status !== "DISPUTED" && order.status !== "CANCELLED";
  const pickupSale =
    perspective === "farmer" && "pickup_url" in order && order.pickup_url
      ? order
      : null;
  const canScanDelivery =
    perspective === "buyer" &&
    !!onScanDelivery &&
    isOpen &&
    IN_TRANSIT_SHIPMENTS.has(order.shipment_status ?? "");
  const canReport =
    perspective === "buyer" &&
    !!onReportProblem &&
    isOpen &&
    order.status !== "COMPLETED" &&
    IN_TRANSIT_SHIPMENTS.has(order.shipment_status ?? "");
  // Reported, but the photo did not arrive: the buyer can send it again.
  const canSendPhoto =
    perspective === "buyer" &&
    !!onReportProblem &&
    order.status === "DISPUTED" &&
    !!order.dispute_reason &&
    order.has_dispute_photo === false;
  const counterparty =
    perspective === "farmer" && "buyer_name" in order
      ? `${t("customer")}: ${order.buyer_business_name || order.buyer_name}`
      : order.farm_name;

  return (
    <View style={styles.card}>
      <View style={styles.topRow}>
        <View style={styles.productIcon}>
          <ProductIcon name={order.product_name} style={styles.productEmoji} />
        </View>
        <View style={styles.productInfo}>
          <Text style={styles.productName}>{order.product_name}</Text>
          {order.variety ? (
            <Text style={styles.variety}>{order.variety}</Text>
          ) : null}
          {batchQualityText(order, t) ? (
            <Text style={styles.variety}>
              {batchQualityText(order, t)}
              {order.harvest_date ? ` · ${harvestLabel(order, t)}` : ""}
            </Text>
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

      {/* Weighing at pickup: a lowered order is shown clearly to both sides. */}
      {order.ordered_quantity_kg != null ? (
        <View style={styles.notice}>
          <Ionicons name="scale-outline" size={18} color="#92400e" />
          <Text style={styles.noticeText}>
            {t("weighedLower")
              .replace("{weighed}", String(Number(order.quantity_kg)))
              .replace("{ordered}", String(Number(order.ordered_quantity_kg)))}
          </Text>
        </View>
      ) : order.returned_kg != null && order.pickup_weight_kg != null ? (
        <View style={styles.notice}>
          <Ionicons name="scale-outline" size={18} color="#92400e" />
          <Text style={styles.noticeText}>
            {t("weighedReturned")
              .replace("{weighed}", String(Number(order.pickup_weight_kg)))
              .replace("{returned}", String(Number(order.returned_kg)))}
          </Text>
        </View>
      ) : order.pickup_weight_kg != null ? (
        <Text style={styles.meta}>
          {t("weighedAtPickup")}: {Number(order.pickup_weight_kg)} kg
        </Text>
      ) : null}

      {pickupSale ? <CourierPoint sale={pickupSale} /> : null}

      {pickupSale && onHandToCourier ? (
        <Pressable
          style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}
          onPress={() => onHandToCourier(pickupSale)}
          accessibilityRole="button"
        >
          <Ionicons name="qr-code-outline" size={20} color="#ffffff" />
          <Text style={styles.actionBtnText}>{t("handToCourier")}</Text>
        </Pressable>
      ) : null}

      {order.refund_amount != null ? (
        <View style={styles.notice}>
          <Ionicons name="cash-outline" size={18} color="#92400e" />
          <Text style={styles.noticeText}>
            {t(perspective === "buyer" ? "refundBuyer" : "refundSeller").replace("{amount}", euro(order.refund_amount))}
          </Text>
        </View>
      ) : null}

      {perspective === "buyer" && order.dropoff_deadline && isOpen ? (
        <View style={styles.notice}>
          <Ionicons name="time-outline" size={18} color="#92400e" />
          <Text style={styles.noticeText}>
            {t("dropoffBuyer").replace("{date}", formatDate(order.dropoff_deadline))}
          </Text>
        </View>
      ) : null}

      {order.auto_complete_at && isOpen ? (
        <View style={styles.notice}>
          <Ionicons name="time-outline" size={18} color="#92400e" />
          <Text style={styles.noticeText}>
            {t(perspective === "buyer" ? "autoCompleteBuyer" : "autoCompleteFarmer").replace(
              "{date}",
              formatDate(order.auto_complete_at)
            )}
          </Text>
        </View>
      ) : null}

      {order.status === "DISPUTED" && order.dispute_reason ? (
        <View style={[styles.notice, styles.problemNotice]}>
          <Ionicons name="alert-circle-outline" size={18} color="#b91c1c" />
          <Text style={[styles.noticeText, styles.problemText]}>
            {t(perspective === "buyer" ? "problemReportedBuyer" : "problemReportedFarmer")}: {order.dispute_reason}
          </Text>
        </View>
      ) : null}

      {canScanDelivery ? (
        <Pressable
          style={({ pressed }) => [styles.actionBtn, pressed && styles.actionBtnPressed]}
          onPress={() => onScanDelivery?.(order)}
          accessibilityRole="button"
        >
          <Ionicons name="scan-outline" size={20} color="#ffffff" />
          <Text style={styles.actionBtnText}>{t("receivedScan")}</Text>
        </Pressable>
      ) : null}

      {canSendPhoto ? (
        <Pressable
          style={({ pressed }) => [styles.reportBtn, pressed && styles.actionBtnPressed]}
          onPress={() => onReportProblem?.(order)}
          accessibilityRole="button"
        >
          <Ionicons name="camera-outline" size={18} color="#b91c1c" />
          <Text style={styles.reportBtnText}>{t("problemPhotoSend")}</Text>
        </Pressable>
      ) : null}

      {canReport ? (
        <Pressable
          style={({ pressed }) => [styles.reportBtn, pressed && styles.actionBtnPressed]}
          onPress={() => onReportProblem?.(order)}
          accessibilityRole="button"
        >
          <Ionicons name="alert-circle-outline" size={18} color="#b91c1c" />
          <Text style={styles.reportBtnText}>{t("reportProblem")}</Text>
        </Pressable>
      ) : null}

      {canRate ? (
        <View style={styles.rateRow}>
          <Text style={styles.rateLabel}>
            {t(order.my_rating ? "yourRating" : "rateFarmerPrompt")}
          </Text>
          <StarRating
            value={order.my_rating ?? 0}
            size={24}
            emptyColor={uiTheme.colors.muted}
            onRate={
              order.my_rating ? undefined : (stars) => onRate?.(order, stars)
            }
          />
        </View>
      ) : null}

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
  productIcon: {
    alignItems: "center",
    justifyContent: "center",
  },
  productEmoji: {
    fontSize: 30,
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
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.pill,
    paddingVertical: 12,
  },
  actionBtnPressed: {
    opacity: 0.75,
  },
  actionBtnText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  rateRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: uiTheme.colors.outline,
  },
  rateLabel: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  meta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  notice: {
    flexDirection: "row",
    gap: 8,
    padding: 10,
    borderRadius: uiTheme.radius.control,
    backgroundColor: "#fef3c7",
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: "#92400e",
  },
  problemNotice: {
    backgroundColor: "#fee2e2",
  },
  problemText: {
    color: "#991b1b",
  },
  reportBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: uiTheme.radius.pill,
    borderWidth: 1,
    borderColor: "#fca5a5",
  },
  reportBtnText: {
    color: "#b91c1c",
    fontSize: 14,
    fontWeight: "700",
  },
});
