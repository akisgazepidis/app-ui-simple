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
import type { Batch, CatalogSearchItem } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";

interface ProductDetailScreenProps {
  item: CatalogSearchItem;
  onViewFarmerProfile: (farmerId: number, farmId: number) => void;
  onBidSuccess: () => void;
}

export default function ProductDetailScreen({
  item,
  onViewFarmerProfile,
  onBidSuccess,
}: ProductDetailScreenProps) {
  const { t } = useLanguage();

  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [loadingBatches, setLoadingBatches] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [quantityKg, setQuantityKg] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [notes, setNotes] = useState("");

  useEffect(() => {
    const loadProductBatches = async () => {
      try {
        const allBatches = await api.getBatches({ q: item.product_name });
        const matching = allBatches.filter(
          (batch) =>
            batch.farm_id === item.farm_id &&
            batch.product_name.toLowerCase() ===
              item.product_name.toLowerCase() &&
            batch.status === "OPEN"
        );

        setBatches(matching);

        if (matching.length > 0) {
          setSelectedBatchId(matching[0].id);
          setQuantityKg(String(matching[0].min_order_kg || 50));
        }
      } catch {
        setBatches([]);
      } finally {
        setLoadingBatches(false);
      }
    };

    void loadProductBatches();
  }, [item]);

  const selectedBatch =
    batches.find((batch) => batch.id === selectedBatchId) ?? null;

  const handleSelectBatch = (batch: Batch) => {
    setSelectedBatchId(batch.id);
    setQuantityKg(String(batch.min_order_kg || 50));
  };

  const handleSubmitBid = async () => {
    if (!selectedBatch) {
      Alert.alert(t("noActiveBatchTitle"), t("noActiveBatchMessage"));
      return;
    }

    const quantity = parseFloat(quantityKg);

    if (isNaN(quantity) || quantity <= 0) {
      Alert.alert(t("error"), t("invalidQuantity"));
      return;
    }

    if (quantity < selectedBatch.min_order_kg) {
      Alert.alert(
        t("minimumOrderTitle"),
        `${t("minimumOrderPrefix")} ${selectedBatch.min_order_kg} kg.`
      );
      return;
    }

    if (quantity > selectedBatch.remaining_quantity_kg) {
      Alert.alert(
        t("insufficientStockTitle"),
        `${t("availableOnly")} ${selectedBatch.remaining_quantity_kg} kg.`
      );
      return;
    }

    setSubmitting(true);

    try {
      await api.createBid(selectedBatch.id, {
        quantity_kg: quantity,
        offered_price_per_kg: selectedBatch.starting_price_per_kg,
        ...(deliveryDate.trim()
          ? { delivery_date: deliveryDate.trim() }
          : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      } as any);

      Alert.alert(t("success"), t("submitBidSuccess"), [
        { text: t("ok"), onPress: onBidSuccess },
      ]);
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("submitBidFailed")
      );
    } finally {
      setSubmitting(false);
    }
  };

  const totalCost =
    (parseFloat(quantityKg) || 0) *
    (selectedBatch?.starting_price_per_kg ?? 0);

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{item.product_name}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.farm_name}</Text>
            </View>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("farmer")}:</Text>
            <Text style={styles.value}>{item.farmer_name}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("region")}:</Text>
            <Text style={styles.value}>{item.region}</Text>
          </View>

          {item.altitude_m !== null && item.altitude_m !== undefined ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("altitude")}:</Text>
              <Text style={styles.value}>{item.altitude_m} m</Text>
            </View>
          ) : null}

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => onViewFarmerProfile(item.farmer_id, item.farm_id)}
          >
            <Text style={styles.secondaryBtnText}>
              {t("viewFarmAndFarmer")}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("availableBatches")}</Text>

          {loadingBatches ? (
            <ActivityIndicator color="#15803d" />
          ) : batches.length === 0 ? (
            <Text style={styles.emptyText}>{t("noOpenBatches")}</Text>
          ) : (
            batches.map((batch) => {
              const active = batch.id === selectedBatchId;

              return (
                <Pressable
                  key={batch.id}
                  style={[
                    styles.batchOption,
                    active && styles.batchOptionActive,
                  ]}
                  onPress={() => handleSelectBatch(batch)}
                >
                  <View style={styles.batchTop}>
                    <Text style={styles.batchTitle}>
                      {t("batch")} #{batch.id}
                      {batch.variety ? ` • ${batch.variety}` : ""}
                    </Text>
                    <Text style={styles.batchPrice}>
                      {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
                    </Text>
                  </View>

                  <Text style={styles.batchMeta}>
                    {t("available")}: {batch.remaining_quantity_kg} kg •{" "}
                    {t("minOrder")}: {batch.min_order_kg} kg
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("submitOffer")}</Text>

          <Text style={styles.inputLabel}>{t("quantityOrder")}</Text>
          <TextInput
            style={styles.input}
            value={quantityKg}
            onChangeText={setQuantityKg}
            keyboardType="decimal-pad"
            placeholder={
              selectedBatch
                ? `${t("minimum")} ${selectedBatch.min_order_kg} kg`
                : t("exampleQuantity")
            }
          />

          <Text style={styles.inputLabel}>{t("farmerPrice")}</Text>
          <Text style={styles.value}>
            {selectedBatch
              ? `${Number(selectedBatch.starting_price_per_kg).toFixed(2)} €/kg`
              : t("selectBatch")}
          </Text>

          <Text style={styles.inputLabel}>{t("deliveryDate")}</Text>
          <TextInput
            style={styles.input}
            value={deliveryDate}
            onChangeText={setDeliveryDate}
            placeholder={t("deliveryDatePlaceholder")}
          />

          <Text style={styles.inputLabel}>{t("notesTerms")}</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={notes}
            onChangeText={setNotes}
            multiline
            numberOfLines={3}
            placeholder={t("notesPlaceholder")}
          />

          <View style={styles.totalBox}>
            <Text style={styles.totalLabel}>{t("offerTotal")}:</Text>
            <Text style={styles.totalValue}>{totalCost.toFixed(2)} €</Text>
          </View>

          <Pressable
            style={[styles.primaryBtn, submitting && styles.btnDisabled]}
            onPress={handleSubmitBid}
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
    gap: 14,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
    flex: 1,
  },
  badge: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: uiTheme.radius.pill,
  },
  badgeText: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
    fontSize: 12,
  },
  sectionTitle: {
    fontSize: 17,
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
  secondaryBtn: {
    marginTop: 6,
    paddingVertical: 10,
    borderRadius: uiTheme.radius.control,
    borderWidth: 1,
    borderColor: uiTheme.colors.primary,
    alignItems: "center",
  },
  secondaryBtnText: {
    color: uiTheme.colors.primary,
    fontWeight: "600",
    fontSize: 14,
  },
  emptyText: {
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  batchOption: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    padding: 12,
    gap: 4,
  },
  batchOptionActive: {
    borderColor: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  batchTop: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  batchTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  batchPrice: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  batchMeta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  textArea: {
    minHeight: 72,
    textAlignVertical: "top",
  },
  totalBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: uiTheme.colors.primarySoft,
    padding: 12,
    borderRadius: uiTheme.radius.control,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 14,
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
    marginTop: 6,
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