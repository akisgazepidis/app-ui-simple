import React from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import type { FarmerSale } from "../types";
import { formatDate } from "../utils/date";
import { uiTheme } from "../theme/uiTheme";

/** Where the farmer takes an order: the courier of the farm's area. */
export default function CourierPoint({ sale }: { sale: FarmerSale }) {
  const { t } = useLanguage();
  if (!sale.courier_name && !sale.courier_address) return null;
  const phone = (sale.courier_phone ?? "").replace(/[^0-9+]/g, "");

  return (
    <View style={styles.box}>
      <Ionicons name="location-outline" size={20} color={uiTheme.colors.primary} />
      <View style={styles.texts}>
        <Text style={styles.label}>
          {sale.dropoff_deadline
            ? t("deliverBy").replace("{date}", formatDate(sale.dropoff_deadline))
            : t("deliverTo")}
        </Text>
        {sale.courier_name ? <Text style={styles.name}>{sale.courier_name}</Text> : null}
        {sale.courier_address ? <Text style={styles.address}>{sale.courier_address}</Text> : null}
        {phone ? (
          <Pressable
            onPress={() => void Linking.openURL(`tel:${phone}`)}
            accessibilityRole="link"
            hitSlop={6}
          >
            <Text style={styles.phone}>📞 {sale.courier_phone}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  texts: {
    flex: 1,
    gap: 1,
  },
  label: {
    fontSize: 12,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  name: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  address: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  phone: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
});
