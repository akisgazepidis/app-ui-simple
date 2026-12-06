import React, { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import {
  EARTH_CATEGORIES,
  type EarthCategory,
} from "../../data/earthProductCategories";
import { getProductsByCategory } from "../../data/earthProducts";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import type { Farm } from "../../types";
import { getProductVarieties } from "../../data/earthProductVarieties";
import { uiTheme } from "../../theme/uiTheme";

const CATEGORY_TRANSLATION_KEYS: Record<EarthCategory, TranslationKey> = {
  Φρούτα: "categoryFruits",
  Λαχανικά: "categoryVegetables",
  Όσπρια: "categoryLegumes",
  Δημητριακά: "categoryGrains",
  Ελαιούχα: "categoryOilseeds",
  Μπαχαρικά: "categorySpices",
  Φαρμακευτικά: "categoryMedicinal",
  Μανιτάρια: "categoryMushrooms",
};

interface AddProductScreenProps {
  farms: Farm[];
  initialFarmId: number;
  onBack: (farmId: number) => void;
  onProductAdded?: (farmId: number) => void;
}

export default function AddProductScreen({
  farms,
  initialFarmId,
  onBack,
  onProductAdded,
}: AddProductScreenProps) {
  const { t } = useLanguage();
  const [selectedFarmId, setSelectedFarmId] = useState(initialFarmId);
  const [selectedCategory, setSelectedCategory] =
    useState<EarthCategory | null>(null);
  const [selectedProduct, setSelectedProduct] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);

  useEffect(() => {
    setSelectedFarmId(initialFarmId);
  }, [initialFarmId]);

  const availableProducts = useMemo(
    () => (selectedCategory ? getProductsByCategory(selectedCategory) : []),
    [selectedCategory]
  );
  const [selectedVariety, setSelectedVariety] = useState<string | null>(null);
  const [varietyDropdownOpen, setVarietyDropdownOpen] = useState(false);

  const availableVarieties = useMemo(
    () => getProductVarieties(selectedProduct),
    [selectedProduct]
  );

  const handleSelectCategory = (category: EarthCategory) => {
    setSelectedCategory(category);
    setSelectedProduct("");
    setSelectedVariety(null);
    setVarietyDropdownOpen(false);
    setCategoryDropdownOpen(false);
    setProductDropdownOpen(false);
  };

  const handleSave = async () => {
    if (!selectedFarmId) {
      Alert.alert(t("error"), t("farmRequired"));
      return;
    }

    if (!selectedCategory) {
      Alert.alert(t("error"), t("categoryRequired"));
      return;
    }

    const cleanName = selectedProduct.trim();
    if (!cleanName) {
      Alert.alert(t("error"), t("productRequired"));
      return;
    }

    setSubmitting(true);

    try {
      const payload: {
        name: string;
        description?: string;
        variety: string | null;
      } = {
        name: cleanName,
        variety: selectedVariety,
      };

      if (description.trim()) {
        payload.description = description.trim();
      }

      await api.addFarmProductsBulk(selectedFarmId, [payload]);
      onProductAdded?.(selectedFarmId);
      onBack(selectedFarmId);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("productSaveFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <Pressable
          style={styles.backBtn}
          onPress={() => onBack(selectedFarmId)}
        >
          <Text style={styles.backText}>{t("back")}</Text>
        </Pressable>
        <Text style={styles.title}>{t("addProductTitle")}</Text>
        <View style={styles.topBarSpacer} />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>{t("farm")}</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          {farms.map((farm) => {
            const active = farm.id === selectedFarmId;

            return (
              <Pressable
                key={farm.id}
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => setSelectedFarmId(farm.id)}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {farm.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>{t("productCategory")}</Text>

        <Pressable
          style={styles.dropdown}
          onPress={() => {
            setCategoryDropdownOpen((open) => !open);
            setProductDropdownOpen(false);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: categoryDropdownOpen }}
        >
          <Text style={styles.dropdownText}>
            {selectedCategory
              ? t(CATEGORY_TRANSLATION_KEYS[selectedCategory])
              : t("productCategory")}
          </Text>
          <Ionicons
            name={categoryDropdownOpen ? "chevron-up" : "chevron-down"}
            size={20}
            color="#6b7280"
          />
        </Pressable>

        {categoryDropdownOpen && (
          <ScrollView
            style={styles.dropdownOptions}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {EARTH_CATEGORIES.map((category) => {
              const active = selectedCategory === category;

              return (
                <Pressable
                  key={category}
                  style={[
                    styles.dropdownOption,
                    active && styles.dropdownOptionActive,
                  ]}
                  onPress={() => handleSelectCategory(category)}
                >
                  <Text
                    style={[
                      styles.dropdownOptionText,
                      active && styles.dropdownOptionTextActive,
                    ]}
                  >
                    {t(CATEGORY_TRANSLATION_KEYS[category])}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>{t("productLabel")}</Text>

        {!selectedCategory ? (
          <Text style={styles.hintText}>{t("chooseCategoryHint")}</Text>
        ) : (
          <>
            <Pressable
              style={styles.dropdown}
              onPress={() => setProductDropdownOpen((open) => !open)}
              accessibilityRole="button"
              accessibilityState={{ expanded: productDropdownOpen }}
            >
              <Text style={styles.dropdownText}>
                {selectedProduct || t("availableProducts")}
              </Text>
              <Ionicons
                name={productDropdownOpen ? "chevron-up" : "chevron-down"}
                size={20}
                color="#6b7280"
              />
            </Pressable>

            {productDropdownOpen && (
              <ScrollView
                style={styles.dropdownOptions}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
              >
                {availableProducts.map((product) => {
                  const active = selectedProduct === product;

                  return (
                    <Pressable
                      key={product}
                      style={[
                        styles.dropdownOption,
                        active && styles.dropdownOptionActive,
                      ]}
                      onPress={() => {
                        setSelectedProduct(product);
                        setSelectedVariety(null);
                        setVarietyDropdownOpen(false);
                        setProductDropdownOpen(false);
                      }}
                    >
                      <Text
                        style={[
                          styles.dropdownOptionText,
                          active && styles.dropdownOptionTextActive,
                        ]}
                      >
                        {product}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </>
        )}
      </View>

      {selectedProduct ? (
        <View style={styles.card}>
          <Text style={styles.label}>{t("varietyOptional")}</Text>

          <Pressable
            style={styles.dropdown}
            onPress={() => setVarietyDropdownOpen((open) => !open)}
            accessibilityRole="button"
            accessibilityState={{ expanded: varietyDropdownOpen }}
          >
            <Text style={styles.dropdownText}>
              {selectedVariety ?? t("varietyNotSpecified")}
            </Text>
            <Ionicons
              name={varietyDropdownOpen ? "chevron-up" : "chevron-down"}
              size={20}
              color="#6b7280"
            />
          </Pressable>

          {varietyDropdownOpen ? (
            <ScrollView
              style={styles.dropdownOptions}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              <Pressable
                style={styles.dropdownOption}
                onPress={() => {
                  setSelectedVariety(null);
                  setVarietyDropdownOpen(false);
                }}
              >
                <Text style={styles.dropdownOptionText}>
                  {t("varietyNotSpecified")}
                </Text>
              </Pressable>

              {availableVarieties.map((variety) => (
                <Pressable
                  key={variety}
                  style={[
                    styles.dropdownOption,
                    selectedVariety === variety && styles.dropdownOptionActive,
                  ]}
                  onPress={() => {
                    setSelectedVariety(variety);
                    setVarietyDropdownOpen(false);
                  }}
                >
                  <Text
                    style={[
                      styles.dropdownOptionText,
                      selectedVariety === variety &&
                        styles.dropdownOptionTextActive,
                    ]}
                  >
                    {variety}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
        </View>
      ) : null}

      {selectedProduct ? (
        <View style={styles.card}>
          <Text style={styles.label}>{t("descriptionOptional")}</Text>
          <TextInput
            style={styles.input}
            placeholder={t("descriptionPlaceholder")}
            value={description}
            onChangeText={setDescription}
          />
        </View>
      ) : null}

      <Pressable
        style={[
          styles.saveBtn,
          (!selectedProduct || submitting) && styles.btnDisabled,
        ]}
        onPress={handleSave}
        disabled={!selectedProduct || submitting}
      >
        <Text style={styles.saveBtnText}>
          {submitting ? t("saving") : t("saveProduct")}
        </Text>
      </Pressable>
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
    gap: 12,
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  backBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  backText: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  topBarSpacer: {
    width: 60,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 14,
    gap: 10,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  hintText: {
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  pillsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: uiTheme.radius.pill,
    backgroundColor: uiTheme.colors.surface,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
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
  dropdown: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surface,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dropdownText: {
    flex: 1,
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  dropdownOptions: {
    maxHeight: 220,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surface,
  },
  dropdownOption: {
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  dropdownOptionActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  dropdownOptionText: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  dropdownOptionTextActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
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
  saveBtn: {
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 13,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 4,
  },
  saveBtnText: {
    color: uiTheme.colors.surface,
    fontWeight: "700",
    fontSize: 15,
  },
  btnDisabled: {
    opacity: 0.5,
  },
});