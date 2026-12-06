import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import type { Batch } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";

interface BatchDetailScreenProps {
  batchId: number;
  onBidSuccess: () => void;
}

export default function BatchDetailScreen({
  batchId,
  onBidSuccess,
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
        setQuantityKg(String(data.min_order_kg || 10));
      } catch (err: any) {
        Alert.alert(t("error"), err?.message || t("batchLoadFailed"));
      } finally {
        setLoading(false);
      }
    };

    void loadBatch();
  }, [batchId, t]);

  const handlePlaceBid = async () => {
    if (!batch) return;

    const quantity = parseFloat(quantityKg);

    if (isNaN(quantity) || quantity <= 0) {
      Alert.alert(t("error"), t("invalidQuantity"));
      return;
    }

    if (quantity < batch.min_order_kg) {
      Alert.alert(
        t("minimumOrderTitle"),
        `${t("minimumOrderPrefix")} ${batch.min_order_kg} kg.`
      );
      return;
    }

    if (quantity > batch.remaining_quantity_kg) {
      Alert.alert(
        t("insufficientStockTitle"),
        `${t("availableOnly")} ${batch.remaining_quantity_kg} kg.`
      );
      return;
    }

    setSubmitting(true);

    try {
      await api.createBid(batch.id, {
        quantity_kg: quantity,
      });

      Alert.alert(t("success"), t("submitBidSuccess"), [
        { text: t("ok"), onPress: onBidSuccess },
      ]);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("submitBidFailed"));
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
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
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
            <Text style={styles.value}>{batch.min_order_kg} kg</Text>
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
          <Text style={styles.sectionTitle}>{t("submitOffer")}</Text>

          <Text style={styles.inputLabel}>{t("quantity")} (kg)</Text>
          <TextInput
            style={styles.input}
            value={quantityKg}
            onChangeText={setQuantityKg}
            keyboardType="decimal-pad"
            placeholder={`${t("minimum")} ${batch.min_order_kg} kg`}
          />

          <View style={styles.totalBox}>
            <Text style={styles.totalLabel}>{t("estimatedTotal")}:</Text>
            <Text style={styles.totalValue}>{totalAmount.toFixed(2)} €</Text>
          </View>

          <Pressable
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
            onPress={handlePlaceBid}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>{t("submitOffer")}</Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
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