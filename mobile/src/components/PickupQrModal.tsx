import React from "react";
import { Modal, Pressable, StyleSheet, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { ProductIcon } from "./ProductIcon";
import CourierPoint from "./CourierPoint";
import type { FarmerSale } from "../types";
import { uiTheme } from "../theme/uiTheme";

interface PickupQrModalProps {
  sale: FarmerSale | null;
  onClose: () => void;
}

/** The farmer shows this QR to the courier, who scans it with the phone camera. */
export default function PickupQrModal({ sale, onClose }: PickupQrModalProps) {
  const { t } = useLanguage();

  return (
    <Modal
      visible={!!sale?.pickup_url}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      {sale?.pickup_url ? (
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.title}>{t("pickupQrTitle")}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
              <Text style={styles.close}>{t("close")}</Text>
            </Pressable>
          </View>

          <View style={styles.productRow}>
            <ProductIcon name={sale.product_name} style={styles.productIcon} />
            <Text style={styles.product}>
              {sale.product_name}
              {sale.variety ? ` · ${sale.variety}` : ""}
            </Text>
          </View>
          <Text style={styles.meta}>
            {Number(sale.quantity_kg)} kg • {sale.buyer_business_name || sale.buyer_name}
          </Text>

          <View style={styles.point}>
            <CourierPoint sale={sale} />
          </View>

          <View style={styles.qrBox}>
            <QRCode value={sale.pickup_url} size={240} />
          </View>

          <Text style={styles.hint}>{t("pickupQrHint")}</Text>
          <Text style={styles.waiting}>{t("pickupQrWaiting")}</Text>
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  productRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  productIcon: {
    fontSize: 20,
  },
  point: {
    alignSelf: "stretch",
    marginTop: 16,
  },
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
    paddingHorizontal: 24,
    paddingTop: 20,
    alignItems: "center",
  },
  header: {
    alignSelf: "stretch",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 24,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  close: {
    fontSize: 16,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  product: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  meta: {
    marginTop: 4,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  qrBox: {
    marginTop: 24,
    padding: 20,
    backgroundColor: "#ffffff",
    borderRadius: 20,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  hint: {
    marginTop: 24,
    fontSize: 15,
    lineHeight: 21,
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  waiting: {
    marginTop: 12,
    fontSize: 13,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
});
