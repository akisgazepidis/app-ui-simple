import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import type { Batch } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";
import {
  checkPurchaseQuantity,
  defaultPurchaseQuantity,
  describePurchaseQuantityError,
  isLeftoverBatch,
} from "../../utils/purchaseRules";

interface BatchDetailScreenProps {
  batchId: number;
  onPurchaseSuccess: () => void;
}

export default function BatchDetailScreen({
  batchId,
  onPurchaseSuccess,
}: BatchDetailScreenProps) {
  const { t } = useLanguage();

  const [batch, setBatch] = useState<Batch | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [quantityKg, setQuantityKg] = useState("");

  useEffect(() => {
    const loadBatch = async () => {
      try {
        const data = await api.getBatch(batchId);
        setBatch(data);
        setQuantityKg(String(defaultPurchaseQuantity(data)));
      } catch (err: any) {
        Alert.alert(t("error"), err?.message || t("batchLoadFailed"));
      } finally {
        setLoading(false);
      }
    };

    void loadBatch();
  }, [batchId, t]);

  const handleBuy = () => {
    if (!batch) return;

    const quantity = parseFloat(quantityKg);

    const quantityError = checkPurchaseQuantity(batch, quantity);
    if (quantityError) {
      const { title, message } = describePurchaseQuantityError(quantityError, t);
      Alert.alert(title, message);
      return;
    }

    const productsTotal = quantity * Number(batch.starting_price_per_kg);

    // The purchase is final, so ask before placing it.
    Alert.alert(
      t("confirmPurchaseTitle"),
      `${batch.product_name}: ${quantity} kg\n${t("productsTotal")}: ${productsTotal.toFixed(2)} €\n\n${t("shippingAddedNote")}\n${t("confirmPurchasePrompt")}`,
      [
        { text: t("cancel"), style: "cancel" },
        { text: t("buyNow"), onPress: () => void placeOrder(batch.id, quantity) },
      ]
    );
  };

  const placeOrder = async (batchId: number, quantity: number) => {
    setSubmitting(true);

    try {
      const order = await api.createOrder(batchId, { quantity_kg: quantity });

      Alert.alert(
        t("success"),
        `${t("purchaseSuccess")} ${Number(order.total_amount).toFixed(2)} €`,
        [{ text: t("ok"), onPress: onPurchaseSuccess }]
      );
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("purchaseFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#15803d" />
      </View>
    );
  }

  if (!batch) {
    return (
      <View style={styles.center}>
        <Text>{t("batchNotFound")}</Text>
      </View>
    );
  }

  const totalAmount =
    (parseFloat(quantityKg) || 0) * batch.starting_price_per_kg;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} {...KEYBOARD_SCROLL_PROPS}>
        <View style={styles.card}>
          <Text style={styles.title}>{batch.product_name}</Text>

          {batch.variety ? (
            <Text style={styles.subtitle}>
              {t("variety")}: {batch.variety}
            </Text>
          ) : null}

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("farmerPrice")}:</Text>
            <Text style={styles.value}>
              {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("available")}:</Text>
            <Text style={styles.value}>{batch.remaining_quantity_kg} kg</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("minOrder")}:</Text>
            <Text style={styles.value}>
              {isLeftoverBatch(batch)
                ? t("leftoverWholeOnly")
                : `${Number(batch.min_order_kg)} kg`}
            </Text>
          </View>

          {batch.quality_grade ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("quality")}:</Text>
              <Text style={styles.value}>{batch.quality_grade}</Text>
            </View>
          ) : null}

          {batch.packaging_type ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("packaging")}:</Text>
              <Text style={styles.value}>{batch.packaging_type}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("buyNow")}</Text>

          <Text style={styles.inputLabel}>{t("quantity")} (kg)</Text>
          <TextInput
            style={styles.input}
            value={quantityKg}
            onChangeText={(text) => setQuantityKg(sanitizeDecimalInput(text))}
            keyboardType="decimal-pad"
            placeholder={`${t("minimum")} ${defaultPurchaseQuantity(batch)} kg`}
          />

          <View style={styles.totalBox}>
            <Text style={styles.totalLabel}>{t("productsTotal")}:</Text>
            <Text style={styles.totalValue}>{totalAmount.toFixed(2)} €</Text>
          </View>
          <Text style={styles.shippingNote}>{t("shippingAddedNote")}</Text>

          <Pressable
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
            onPress={handleBuy}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>{t("buyNow")}</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  shippingNote: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: uiTheme.colors.background,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
    gap: 10,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  label: {
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  value: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.text,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  totalBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: uiTheme.colors.primarySoft,
    padding: 12,
    borderRadius: uiTheme.radius.control,
    marginTop: 6,
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  totalValue: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 8,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: uiTheme.colors.surface,
    fontSize: 16,
    fontWeight: "700",
  },
});