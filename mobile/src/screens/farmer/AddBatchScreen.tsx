import React, { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import { Product } from "../../types";
import { uiTheme } from "../../theme/uiTheme";

interface AddBatchScreenProps {
  farmId: number;
  product: Product;
  onSuccess?: (farmId: number) => void;
}

type PackagingType = "CARTON" | "CRATE" | "SACK";

export default function AddBatchScreen({
  farmId,
  product,
  onSuccess,
}: AddBatchScreenProps) {
  const { t } = useLanguage();
  const todayIso = new Date().toISOString().slice(0, 10);

  const [totalQuantityKg, setTotalQuantityKg] = useState("");
  const [minOrderKg, setMinOrderKg] = useState("");
  const [startingPricePerKg, setStartingPricePerKg] = useState("");
  const [harvestDate, setHarvestDate] = useState(todayIso);
  const [packagingType, setPackagingType] =
    useState<PackagingType>("CRATE");
  const [submitting, setSubmitting] = useState(false);

  const packagingOptions: {
    label: string;
    value: PackagingType;
  }[] = [
    { label: t("packagingCarton"), value: "CARTON" },
    { label: t("packagingCrate"), value: "CRATE" },
    { label: t("packagingSack"), value: "SACK" },
  ];

  const handleSubmit = async () => {
    const quantity = Number(totalQuantityKg.trim());
    const minimumQuantity = Number(
      minOrderKg.trim() || totalQuantityKg.trim()
    );
    const price = Number(startingPricePerKg.trim());
    const date = harvestDate.trim();

    if (!quantity || quantity <= 0) {
      Alert.alert(t("error"), t("invalidQuantity"));
      return;
    }

    if (
      !minimumQuantity ||
      minimumQuantity <= 0 ||
      minimumQuantity > quantity
    ) {
      Alert.alert(t("error"), t("invalidMinOrder"));
      return;
    }

    if (!price || price <= 0) {
      Alert.alert(t("error"), t("invalidStartingPrice"));
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      Alert.alert(t("error"), t("invalidDateFormat"));
      return;
    }

    setSubmitting(true);

    try {
      await api.createBatch({
        farm_id: farmId,
        product_id: product.id,
        product_name: product.name,
        variety: product.variety ?? null,
        quality_grade: "GRADE_A",
        packaging_type: packagingType,
        total_quantity_kg: quantity,
        min_order_kg: minimumQuantity,
        starting_price_per_kg: price,
        harvest_date: date,
      });

      Alert.alert(t("success"), t("harvestSaved"), [
        {
          text: t("ok"),
          onPress: () => onSuccess?.(farmId),
        },
      ]);
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("harvestSaveFailed")
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.productTitle}>{product.name}</Text>
        <Text style={styles.subtitle}>{t("newHarvestTitle")}</Text>

        <Text style={styles.label}>{t("quantityKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("exampleQuantity")}
          value={totalQuantityKg}
          onChangeText={setTotalQuantityKg}
          keyboardType="decimal-pad"
        />

        <Text style={styles.label}>{t("harvestDateLabel")}</Text>
        <TextInput
          style={styles.input}
          placeholder="2026-12-01"
          value={harvestDate}
          onChangeText={setHarvestDate}
          autoCapitalize="none"
        />

        <Text style={styles.label}>{t("pricePerKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder="2.40"
          value={startingPricePerKg}
          onChangeText={setStartingPricePerKg}
          keyboardType="decimal-pad"
        />

        <Text style={styles.label}>{t("minOrderKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder="20"
          value={minOrderKg}
          onChangeText={setMinOrderKg}
          keyboardType="decimal-pad"
        /><Text style={styles.label}>{t("varietyOptional")}</Text>

        <Text style={styles.label}>{t("packaging")}</Text>
        <View style={styles.pillsRow}>
          {packagingOptions.map((option) => {
            const active = packagingType === option.value;

            return (
              <Pressable
                key={option.value}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => setPackagingType(option.value)}
              >
                <Text
                  style={[
                    styles.pillText,
                    active && styles.pillTextActive,
                  ]}
                >
                  {option.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Pressable
          style={[
            styles.submitBtn,
            submitting && styles.btnDisabled,
          ]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          <Text style={styles.submitText}>
            {submitting ? t("saving") : t("saveHarvest")}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
    gap: 10,
  },
  productTitle: {
    fontSize: 20,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  subtitle: {
    fontSize: 13,
    color: uiTheme.colors.muted,
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  pillsRow: {
    flexDirection: "row",
    gap: 8,
  },
  pill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: uiTheme.radius.pill,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    alignItems: "center",
    backgroundColor: uiTheme.colors.surface,
  },
  pillActive: {
    backgroundColor: uiTheme.colors.primarySoft,
    borderColor: uiTheme.colors.primarySoft,
  },
  pillText: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  pillTextActive: {
    color: uiTheme.colors.primary,
  },
  submitBtn: {
    marginTop: 8,
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 13,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
  },
  submitText: {
    color: uiTheme.colors.surface,
    fontSize: 15,
    fontWeight: "700",
  },
  btnDisabled: {
    opacity: 0.6,
  },
  varietyTrigger: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: uiTheme.colors.surface,
  },
  varietyTriggerText: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  varietyArrow: {
    fontSize: 11,
    color: uiTheme.colors.muted,
  },
  varietyMenu: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surface,
    overflow: "hidden",
  },
  varietyList: {
    maxHeight: 180,
  },
  varietyOption: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  varietyOptionSelected: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  varietyOptionText: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  varietyOptionTextSelected: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
});