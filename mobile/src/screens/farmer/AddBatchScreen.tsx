import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  QUALITY_GRADES,
  qualityLabel,
  type PackagingType,
  type QualityGrade,
} from "../../utils/batchLabels";
import { formatDate, formatLocalDate, parseDisplayDate } from "../../utils/date";
import { DateField } from "../../components/DateField";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { Text, TextInput } from "../../components/FixedText";
import { api, type ProductStandard } from "../../api/client";
import type { TranslationKey } from "../../i18n/LanguageContext";
import { useLanguage } from "../../i18n/LanguageContext";
import type { Batch, Product } from "../../types";
import { uiTheme } from "../../theme/uiTheme";
import { useHeaderHeight } from "@react-navigation/elements";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface AddBatchScreenProps {
  farmId: number;
  /** Required when creating a new harvest. */
  product?: Product;
  /** When given, the screen edits this harvest instead of creating one. */
  batch?: Batch;
  onSuccess?: (farmId: number) => void;
}


const PACKAGING_VALUES: PackagingType[] = ["CARTON", "CRATE", "SACK"];

function toPackagingType(value?: string | null): PackagingType {
  return PACKAGING_VALUES.includes(value as PackagingType)
    ? (value as PackagingType)
    : "CRATE";
}

// The backend sends Decimal fields as strings, so normalise them for inputs.
function toInputValue(value: number | string | null | undefined): string {
  if (value === null || value === undefined) return "";
  const num = Number(value);
  return Number.isFinite(num) ? String(num) : "";
}

const CLASS_KEYS: Record<string, TranslationKey> = {
  EXTRA: "qualityClassExtra",
  CLASS_I: "qualityClassI",
  CLASS_II: "qualityClassII",
};

export default function AddBatchScreen({
  farmId,
  product,
  batch,
  onSuccess,
}: AddBatchScreenProps) {
  const { t } = useLanguage();
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const isEditMode = !!batch;
  const today = new Date();
  const todayText = formatLocalDate(today);

  const soldQuantityKg = batch
    ? Number(batch.total_quantity_kg) - Number(batch.remaining_quantity_kg)
    : 0;

  const [totalQuantityKg, setTotalQuantityKg] = useState(
    toInputValue(batch?.total_quantity_kg)
  );
  const [minOrderKg, setMinOrderKg] = useState(
    toInputValue(batch?.min_order_kg)
  );
  const [startingPricePerKg, setStartingPricePerKg] = useState(
    toInputValue(batch?.starting_price_per_kg)
  );
  const [harvestDate, setHarvestDate] = useState(
    batch?.harvest_date ? formatDate(batch.harvest_date) : todayText
  );
  // No default: the farmer has to choose A, B or C for each harvest.
  const [qualityGrade, setQualityGrade] = useState<QualityGrade | null>(
    QUALITY_GRADES.includes(batch?.quality_grade as QualityGrade)
      ? (batch!.quality_grade as QualityGrade)
      : null
  );
  // Products with an EU standard use its classes instead of A/B/C (loaded from the server).
  const [standard, setStandard] = useState<ProductStandard | null>(null);
  const [qualityClass, setQualityClass] = useState<string | null>(null);
  const [sizeLabel, setSizeLabel] = useState("");
  const [packagingType, setPackagingType] = useState<PackagingType>(
    toPackagingType(batch?.packaging_type)
  );
  const [submitting, setSubmitting] = useState(false);

  const productName = batch?.product_name ?? product?.name ?? "";

  useEffect(() => {
    let active = true;
    api
      .getProductStandards()
      .then((all) => {
        if (!active) return;
        const key = productName.trim().toLowerCase();
        setStandard(all.find((p) => p.product.toLowerCase() === key) ?? null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [productName]);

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
    const date = parseDisplayDate(harvestDate);

    if (!quantity || quantity <= 0) {
      Alert.alert(t("error"), t("invalidQuantity"));
      return;
    }

    if (isEditMode && quantity < soldQuantityKg) {
      Alert.alert(
        t("error"),
        `${t("quantityBelowSold")} ${soldQuantityKg} kg.`
      );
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

    if (!date) {
      Alert.alert(t("error"), t("invalidDateFormat"));
      return;
    }

    const classBased = !!standard && standard.classes.length > 0;
    const useClass = classBased && !batch;
    if (useClass ? !qualityClass : !qualityGrade && !classBased) {
      Alert.alert(t("error"), t("qualityRequired"));
      return;
    }

    setSubmitting(true);

    try {
      if (batch) {
        await api.updateBatch(batch.id, {
          ...(classBased ? {} : { quality_grade: qualityGrade! }),
          packaging_type: packagingType,
          total_quantity_kg: quantity,
          min_order_kg: minimumQuantity,
          starting_price_per_kg: price,
          harvest_date: date,
        });
      } else {
        if (!product) {
          throw new Error(t("harvestSaveFailed"));
        }

        await api.createBatch({
          farm_id: farmId,
          product_id: product.id,
          product_name: product.name,
          variety: product.variety ?? null,
          ...(classBased
            ? { quality_class: qualityClass!, size_label: sizeLabel.trim() || null }
            : { quality_grade: qualityGrade!, ...(standard ? { size_label: sizeLabel.trim() || null } : {}) }),
          packaging_type: packagingType,
          total_quantity_kg: quantity,
          min_order_kg: minimumQuantity,
          starting_price_per_kg: price,
          harvest_date: date,
        });
      }

      Alert.alert(
        t("success"),
        t(isEditMode ? "harvestUpdated" : "harvestSaved"),
        [
          {
            text: t("ok"),
            onPress: () => onSuccess?.(farmId),
          },
        ]
      );
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("harvestSaveFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    // The save button lives in a footer that rides on top of the keyboard,
    // so it is always reachable while typing.
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      keyboardVerticalOffset={headerHeight}
    >
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <View style={styles.card}>
        <Text style={styles.productTitle}>
          {productName}
          {batch?.variety ? ` • ${batch.variety}` : ""}
        </Text>
        <Text style={styles.subtitle}>
          {t(isEditMode ? "editHarvestTitle" : "newHarvestTitle")}
        </Text>

        <Text style={styles.label}>{t("quantityKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("exampleQuantity")}
          value={totalQuantityKg}
          onChangeText={(text) => setTotalQuantityKg(sanitizeDecimalInput(text))}
          keyboardType="decimal-pad"
        />
        {isEditMode && soldQuantityKg > 0 ? (
          <Text style={styles.hint}>
            {t("alreadySold")}: {soldQuantityKg} kg
          </Text>
        ) : null}

        <Text style={styles.label}>{t("harvestDateLabel")}</Text>
        <DateField
          style={styles.input}
          value={(() => {
            const iso = parseDisplayDate(harvestDate);
            return iso ? new Date(`${iso}T00:00:00`) : null;
          })()}
          onChange={(date) =>
            setHarvestDate(
              formatLocalDate(date)
            )
          }
          placeholder="8-12-2026"
          minimumDate={new Date(2000, 0, 1)}
        />

        <Text style={styles.label}>{t("pricePerKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder="2.40"
          value={startingPricePerKg}
          onChangeText={(text) => setStartingPricePerKg(sanitizeDecimalInput(text))}
          keyboardType="decimal-pad"
        />

        <Text style={styles.label}>{t("minOrderKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder="20"
          value={minOrderKg}
          onChangeText={(text) => setMinOrderKg(sanitizeDecimalInput(text))}
          keyboardType="decimal-pad"
        />

        {standard && standard.classes.length > 0 && !batch ? (
          <>
            <Text style={styles.label}>{t("qualityClassLabel")}</Text>
            <View style={styles.pillsRow}>
              {standard.classes.map((cls) => {
                const active = qualityClass === cls;
                return (
                  <Pressable
                    key={cls}
                    style={[styles.pill, styles.gradePill, active && styles.pillActive]}
                    onPress={() => setQualityClass(cls)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text style={[styles.pillText, active && styles.pillTextActive]}>
                      {t(CLASS_KEYS[cls] ?? "qualityClassLabel")}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {standard.size_kind ? (
              <>
                <Text style={styles.label}>{t("sizeLabel")}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={standard.size_note ?? ""}
                  placeholderTextColor="#9ca3af"
                  value={sizeLabel}
                  onChangeText={setSizeLabel}
                />
              </>
            ) : null}
          </>
        ) : null}
        {!standard || standard.classes.length === 0 ? (
          <>
        <Text style={styles.label}>{t("qualityRequiredLabel")}</Text>
        <View style={styles.pillsRow}>
          {QUALITY_GRADES.map((grade) => {
            const active = qualityGrade === grade;

            return (
              <Pressable
                key={grade}
                style={[styles.pill, styles.gradePill, active && styles.pillActive]}
                onPress={() => setQualityGrade(grade)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {qualityLabel(grade)}
                </Text>
              </Pressable>
            );
          })}
        </View>
            {standard && standard.size_kind && !batch ? (
              <>
                <Text style={styles.label}>{t("sizeLabel")}</Text>
                <TextInput
                  style={styles.input}
                  placeholder={standard.size_note ?? ""}
                  placeholderTextColor="#9ca3af"
                  value={sizeLabel}
                  onChangeText={setSizeLabel}
                />
              </>
            ) : null}
          </>
        ) : null}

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

      </View>
    </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
        <Pressable
          style={[styles.submitBtn, submitting && styles.btnDisabled]}
          onPress={handleSubmit}
          disabled={submitting}
        >
          <Text style={styles.submitText}>
            {submitting
              ? t("saving")
              : t(isEditMode ? "saveChanges" : "saveHarvest")}
          </Text>
        </Pressable>
      </View>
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
  hint: {
    fontSize: 12,
    color: uiTheme.colors.muted,
    marginTop: -4,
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
  gradePill: {
    minWidth: 56,
    alignItems: "center",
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
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: uiTheme.colors.background,
    borderTopWidth: 1,
    borderTopColor: uiTheme.colors.outline,
  },
  submitBtn: {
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
});
