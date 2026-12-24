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
  sizeInline,
  sizeParts,
  type PackagingType,
  type QualityGrade,
} from "../../utils/batchLabels";
import { formatDate, formatLocalDate, parseDisplayDate } from "../../utils/date";
import { DateField } from "../../components/DateField";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { Text, TextInput } from "../../components/FixedText";
import { api, type ProductStandard } from "../../api/client";
import type { TranslationKey } from "../../i18n/LanguageContext";
import { useLanguage } from "../../i18n/LanguageContext";
import type { Batch, Product } from "../../types";
import { uiTheme } from "../../theme/uiTheme";
import { useHeaderHeight } from "@react-navigation/elements";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface AddBatchScreenProps {
  farmId: number;
  /** Required when creating a new harvest. */
  product?: Product;
  /** When given, the screen edits this harvest instead of creating one. */
  batch?: Batch;
  onSuccess?: (farmId: number) => void;
}


// Decision 24/12: before packing the harvest comes in crates or sacks only.
const PACKAGING_VALUES: PackagingType[] = ["CRATE", "SACK"];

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

/** Best quality first: a lower quality may not cost more than a better one of the same size. */
const QUALITY_RANK: Record<string, number> = {
  EXTRA: 0, CLASS_I: 1, CLASS_II: 2, GRADE_A: 0, GRADE_B: 1, GRADE_C: 2,
};

/** One plain-language line per quality, for farmers who don't know the EU terms. */
const QUALITY_HELP_KEYS: Record<string, TranslationKey> = {
  EXTRA: "qualityHelpExtra",
  CLASS_I: "qualityHelpI",
  CLASS_II: "qualityHelpII",
  GRADE_A: "qualityHelpA",
  GRADE_B: "qualityHelpB",
  GRADE_C: "qualityHelpC",
};

type CategoryDraft = {
  key: number;
  /** EU class (EXTRA, CLASS_I, CLASS_II) or, for products without classes, the A/B/C grade. */
  quality: string | null;
  size: string;
  kg: string;
  price: string;
};

/** The size choice for classes the standard lets go unsized. */
const MIXED_SIZES = "__mixed__";

let nextCategoryKey = 1;
const newCategory = (): CategoryDraft => ({
  key: nextCategoryKey++,
  quality: null,
  size: "",
  kg: "",
  price: "",
});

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
  // Suggested price per quality for this product, shown as the price field's hint.
  const [defaultPrices, setDefaultPrices] = useState<Record<string, string>>({});
  const [packagingType, setPackagingType] = useState<PackagingType>(
    toPackagingType(batch?.packaging_type)
  );
  const [submitting, setSubmitting] = useState(false);
  // New harvest: one row per category of the sorting, each with its own kilos and price.
  const [categories, setCategories] = useState<CategoryDraft[]>(() => [newCategory()]);
  // Only one category is open at a time; the others fold into a one-line summary.
  const [openKey, setOpenKey] = useState<number | null>(() => categories[0]?.key ?? null);
  const addCategory = () => {
    const next = newCategory();
    setCategories((rows) => [...rows, next]);
    setOpenKey(next.key);
  };

  const updateCategory = (key: number, change: Partial<CategoryDraft>) =>
    setCategories((rows) => rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const removeCategory = (key: number) => {
    if (categories.length <= 1) return;
    const left = categories.filter((row) => row.key !== key);
    setCategories(left);
    if (openKey === key) setOpenKey(left[left.length - 1].key);
  };
  const harvestTotalKg = categories.reduce((sum, row) => sum + (Number(row.kg) || 0), 0);
  const harvestTotalValue = categories.reduce(
    (sum, row) => sum + (Number(row.kg) || 0) * (Number(row.price) || 0),
    0
  );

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
    api
      .getDefaultPrices()
      .then((all) => active && setDefaultPrices(all[productName.trim()] ?? {}))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [productName]);

  const packagingOptions: {
    label: string;
    value: PackagingType;
  }[] = [
    { label: t("packagingCrate"), value: "CRATE" },
    { label: t("packagingSack"), value: "SACK" },
  ];

  // Within the same size, a lower quality may not cost more than a better one (also checked by the server).
  const nameOf = (row: CategoryDraft) => {
    const classBased = !!standard && standard.classes.length > 0;
    const quality = classBased
      ? t(CLASS_KEYS[row.quality!] ?? "qualityClassLabel")
      : `${t("quality")} ${qualityLabel(row.quality)}`;
    return row.size && row.size !== MIXED_SIZES ? `${quality} ${sizeInline(row.size, t)}` : quality;
  };
  const sizeOf = (row: CategoryDraft) => (row.size === MIXED_SIZES ? "" : row.size);
  /** The message when this category costs more than a better quality of the same size, else null. */
  const priceConflict = (row: CategoryDraft): string | null => {
    if (!row.quality || !(Number(row.price) > 0)) return null;
    const better = categories.find(
      (other) =>
        other.key !== row.key &&
        !!other.quality &&
        Number(other.price) > 0 &&
        sizeOf(other) === sizeOf(row) &&
        (QUALITY_RANK[row.quality!] ?? 0) > (QUALITY_RANK[other.quality!] ?? 0) &&
        Number(row.price) > Number(other.price)
    );
    return better
      ? t("priceOrderError").replace("{lower}", nameOf(row)).replace("{higher}", nameOf(better))
      : null;
  };

  const handleCreate = async () => {
    if (!product) {
      Alert.alert(t("error"), t("harvestSaveFailed"));
      return;
    }
    const date = parseDisplayDate(harvestDate);
    if (!date) {
      Alert.alert(t("error"), t("invalidDateFormat"));
      return;
    }
    const classBased = !!standard && standard.classes.length > 0;
    for (const [index, row] of categories.entries()) {
      const prefix = `${t("categoryTitle")} ${index + 1}: `;
      if (!row.quality) {
        setOpenKey(row.key);
        Alert.alert(t("error"), prefix + t("qualityRequired"));
        return;
      }
      if ((standard?.size_ranges.length ?? 0) > 0 && !row.size) {
        setOpenKey(row.key);
        Alert.alert(t("error"), prefix + t("sizeRequired"));
        return;
      }
      if (!(Number(row.kg) > 0)) {
        setOpenKey(row.key);
        Alert.alert(t("error"), prefix + t("invalidQuantity"));
        return;
      }
      if (!(Number(row.price) > 0)) {
        setOpenKey(row.key);
        Alert.alert(t("error"), prefix + t("invalidStartingPrice"));
        return;
      }
    }

    for (const row of categories) {
      const conflict = priceConflict(row);
      if (conflict) {
        setOpenKey(row.key);
        Alert.alert(t("error"), conflict);
        return;
      }
    }

    setSubmitting(true);
    try {
      await api.createHarvest({
        farm_id: farmId,
        product_id: product.id,
        product_name: product.name,
        variety: product.variety ?? null,
        packaging_type: packagingType,
        harvest_date: date,
        categories: categories.map((row) => ({
          ...(classBased
            ? { quality_class: row.quality! }
            : { quality_grade: row.quality as QualityGrade }),
          size_label: row.size && row.size !== MIXED_SIZES ? row.size : null,
          total_quantity_kg: Number(row.kg),
          price_per_kg: Number(row.price),
        })),
      });
      Alert.alert(t("success"), t("harvestSaved"), [
        { text: t("ok"), onPress: () => onSuccess?.(farmId) },
      ]);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("harvestSaveFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdate = async () => {
    const quantity = Number(totalQuantityKg.trim());
    const price = Number(startingPricePerKg.trim());
    const date = parseDisplayDate(harvestDate);

    if (!quantity || quantity <= 0) {
      Alert.alert(t("error"), t("invalidQuantity"));
      return;
    }

    if (quantity < soldQuantityKg) {
      Alert.alert(
        t("error"),
        `${t("quantityBelowSold")} ${soldQuantityKg} kg.`
      );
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

    if (!batch) return;
    const classBased = !!standard && standard.classes.length > 0;
    if (!qualityGrade && !classBased) {
      Alert.alert(t("error"), t("qualityRequired"));
      return;
    }

    setSubmitting(true);

    try {
      await api.updateBatch(batch.id, {
        ...(classBased ? {} : { quality_grade: qualityGrade! }),
        packaging_type: packagingType,
        total_quantity_kg: quantity,
        starting_price_per_kg: price,
        harvest_date: date,
      });

      Alert.alert(t("success"), t("harvestUpdated"), [
        { text: t("ok"), onPress: () => onSuccess?.(farmId) },
      ]);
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

        {isEditMode ? (
          <>
        <Text style={styles.label}>{t("quantityKg")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("exampleQuantity")}
          value={totalQuantityKg}
          onChangeText={(text) => setTotalQuantityKg(sanitizeDecimalInput(text))}
          keyboardType="decimal-pad"
        />
        {soldQuantityKg > 0 ? (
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
          onChange={(date) => setHarvestDate(formatLocalDate(date))}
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
          </>
        ) : null}
          </>
        ) : (
          <>
        <Text style={styles.label}>{t("harvestDateLabel")}</Text>
        <DateField
          style={styles.input}
          value={(() => {
            const iso = parseDisplayDate(harvestDate);
            return iso ? new Date(`${iso}T00:00:00`) : null;
          })()}
          onChange={(date) => setHarvestDate(formatLocalDate(date))}
          placeholder="8-12-2026"
          minimumDate={new Date(2000, 0, 1)}
        />

        <Text style={styles.sectionTitle}>{t("categoriesTitle")}</Text>
        <Text style={styles.hint}>{t("categoriesHint")}</Text>

        {categories.map((row, index) => {
          const classBased = !!standard && standard.classes.length > 0;
          const options: string[] = classBased ? standard!.classes : QUALITY_GRADES;
          const qualityName = (option: string) =>
            classBased ? t(CLASS_KEYS[option] ?? "qualityClassLabel") : `${t("quality")} ${qualityLabel(option)}`;
          const sizeName = row.size === MIXED_SIZES ? t("mixedSizes") : sizeInline(row.size, t);
          const open = openKey === row.key;
          const conflict = priceConflict(row);
          const summary =
            Number(row.kg) > 0 || Number(row.price) > 0
              ? `${row.kg || "—"} kg · ${row.price ? `€${Number(row.price).toFixed(2)}/kg` : "—"}`
              : t("categoryIncomplete");
          const title = row.quality
            ? [qualityName(row.quality), sizeName].filter(Boolean).join(" · ")
            : t("categoryNew");
          return (
            <View
              key={row.key}
              style={[styles.categoryCard, open && styles.categoryCardOpen, conflict && styles.categoryCardConflict]}
            >
              <Pressable
                style={styles.categoryHeader}
                onPress={() => setOpenKey(open ? null : row.key)}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
              >
                <View style={styles.categoryBadge}>
                  <Text style={styles.categoryBadgeText}>{index + 1}</Text>
                </View>
                <View style={styles.categoryHeaderText}>
                  <Text style={styles.categoryTitle} numberOfLines={1}>
                    {title}
                  </Text>
                  {!open ? (
                    <Text style={styles.categorySummary} numberOfLines={1}>
                      {summary}
                    </Text>
                  ) : null}
                  {!open && conflict ? (
                    <Text style={styles.conflictText} numberOfLines={2}>
                      {conflict}
                    </Text>
                  ) : null}
                </View>
                {open && categories.length > 1 ? (
                  <Pressable
                    onPress={() => removeCategory(row.key)}
                    accessibilityRole="button"
                    hitSlop={8}
                  >
                    <Text style={styles.removeText}>{t("removeCategory")}</Text>
                  </Pressable>
                ) : null}
                <Ionicons
                  name={open ? "chevron-up" : "chevron-down"}
                  size={20}
                  color={uiTheme.colors.muted}
                />
              </Pressable>

              {open ? (
              <>

              <Text style={styles.label}>
                {t(classBased ? "qualityClassLabel" : "qualityRequiredLabel")}
              </Text>
              <View style={styles.qualityList}>
                {options.map((option) => {
                  const active = row.quality === option;
                  const help = QUALITY_HELP_KEYS[option];
                  return (
                    <Pressable
                      key={option}
                      style={[styles.qualityOption, active && styles.qualityOptionActive]}
                      onPress={() =>
                        updateCategory(row.key, {
                          quality: option,
                          // Mixed sizes only for the classes the standard allows.
                          ...(row.size === MIXED_SIZES && !(classBased && standard!.unsized_classes.includes(option))
                            ? { size: "" }
                            : {}),
                        })
                      }
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active }}
                      accessibilityHint={help ? t(help) : undefined}
                    >
                      <Text
                        style={[styles.qualityName, active && styles.pillTextActive]}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {qualityName(option)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {/* The plain-language explanation of the chosen quality only, to keep the block short. */}
              {row.quality && QUALITY_HELP_KEYS[row.quality] ? (
                <Text style={styles.qualityHelp}>{t(QUALITY_HELP_KEYS[row.quality])}</Text>
              ) : null}

              {standard && standard.size_ranges.length > 0 ? (
                <>
                  <Text style={styles.label}>
                    {t(sizeParts(standard.size_ranges[0]).unit)} *
                  </Text>
                  <GreekRegionalUnitDropdown<string>
                    value={row.size}
                    onChange={(range) => updateCategory(row.key, { size: range })}
                    placeholder={t("chooseSize")}
                    searchable={false}
                    options={[
                      ...standard.size_ranges,
                      ...(classBased && row.quality && standard.unsized_classes.includes(row.quality)
                        ? [MIXED_SIZES]
                        : []),
                    ]}
                    labelOf={(range) => (range === MIXED_SIZES ? t("mixedSizes") : sizeParts(range).value)}
                  />
                </>
              ) : null}

              <View style={styles.categoryRow}>
                <View style={styles.categoryField}>
                  <Text style={styles.label}>{t("quantityKg")}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t("exampleQuantity")}
                    value={row.kg}
                    onChangeText={(text) => updateCategory(row.key, { kg: sanitizeDecimalInput(text) })}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={styles.categoryField}>
                  <Text style={styles.label}>{t("pricePerKg")}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={
                      row.quality && defaultPrices[row.quality]
                        ? Number(defaultPrices[row.quality]).toFixed(2)
                        : "2.40"
                    }
                    value={row.price}
                    onChangeText={(text) => updateCategory(row.key, { price: sanitizeDecimalInput(text) })}
                    keyboardType="decimal-pad"
                  />
                </View>
              </View>
              {conflict ? <Text style={styles.conflictText}>{conflict}</Text> : null}
              </>
              ) : null}
            </View>
          );
        })}

        <Pressable
          style={styles.addCategoryBtn}
          onPress={addCategory}
          accessibilityRole="button"
        >
          <Text style={styles.addCategoryText}>+ {t("addCategory")}</Text>
        </Pressable>
        {/* Big and clear, so the seller checks the kilos before saving. */}
        <View style={styles.totalBox}>
          <Text style={styles.totalLabel}>{t("harvestTotal")}</Text>
          <Text style={styles.totalKg}>{harvestTotalKg.toLocaleString("el-GR")} kg</Text>
          <Text style={styles.totalMeta}>
            {categories.length} {t(categories.length === 1 ? "categoryOne" : "categoryMany")}
            {harvestTotalValue > 0 ? ` · ${t("harvestValue")} €${harvestTotalValue.toFixed(2)}` : ""}
          </Text>
        </View>
          </>
        )}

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
          onPress={isEditMode ? handleUpdate : handleCreate}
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
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
    marginTop: 8,
  },
  categoryCard: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: 16,
    backgroundColor: uiTheme.colors.background,
    padding: 12,
    gap: 8,
  },
  categoryCardOpen: {
    borderColor: uiTheme.colors.primary,
  },
  categoryCardConflict: {
    borderColor: "#dc2626",
  },
  conflictText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#b91c1c",
  },
  categoryHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  categoryHeaderText: {
    flex: 1,
    gap: 2,
  },
  categorySummary: {
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  categoryBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: uiTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  categoryBadgeText: {
    fontSize: 12,
    fontWeight: "700",
    color: uiTheme.colors.surface,
  },
  categoryTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  qualityList: {
    flexDirection: "row",
    gap: 8,
  },
  qualityOption: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.background,
  },
  qualityOptionActive: {
    backgroundColor: uiTheme.colors.primarySoft,
    borderColor: uiTheme.colors.primary,
  },
  qualityName: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  qualityHelp: {
    fontSize: 12,
    lineHeight: 16,
    color: uiTheme.colors.muted,
  },
  removeText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#b91c1c",
  },
  categoryRow: {
    flexDirection: "row",
    gap: 10,
  },
  categoryField: {
    flex: 1,
    gap: 6,
  },
  totalBox: {
    marginTop: 6,
    borderWidth: 2,
    borderColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.primarySoft,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: "center",
    gap: 2,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.primary,
    textTransform: "uppercase",
  },
  totalKg: {
    fontSize: 30,
    fontWeight: "800",
    color: uiTheme.colors.text,
  },
  totalMeta: {
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  addCategoryBtn: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.control,
    paddingVertical: 11,
    alignItems: "center",
  },
  addCategoryText: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.primary,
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
