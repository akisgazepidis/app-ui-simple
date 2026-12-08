import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import {
  EARTH_CATEGORIES,
  type EarthCategory,
} from "../../data/earthProductCategories";
import {
  EARTH_PRODUCTS,
  getCategoryForProduct,
  getProductsByCategory,
} from "../../data/earthProducts";
import { getProductVarieties } from "../../data/earthProductVarieties";
import { getCategoryEmoji, getProductEmoji } from "../../data/earthProductIcons";
import { matchesSearch } from "../../utils/searchText";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import type { User } from "../../types";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { getGreekRegionalUnit } from "../../data/greeceRegions";
import type { GreekRegionalUnit } from "../../data/greeceRegions";
import { uiTheme } from "../../theme/uiTheme";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";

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

type PendingProduct = { name: string; variety: string | null };
type OpenDropdown = "category" | "product" | "variety" | null;

interface FarmerOnboardingScreenProps {
  user: User;
  onCompleted: (updatedUser: User) => void;
}

export default function FarmerOnboardingScreen({
  user,
  onCompleted,
}: FarmerOnboardingScreenProps) {
  const { t } = useLanguage();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const cardYRef = useRef(0);
  const fieldYRef = useRef<Record<string, number>>({});

  // Bring a field near the top so the keyboard (and the region list) never cover it.
  const revealField = (key: string) => {
    const y = fieldYRef.current[key];
    if (y == null) return;
    setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(0, cardYRef.current + y - 24), animated: true });
    }, 250);
  };

  const trackField = (key: string) => (event: { nativeEvent: { layout: { y: number } } }) => {
    fieldYRef.current[key] = event.nativeEvent.layout.y;
  };

  const [farmName, setFarmName] = useState("");
  const [altitude, setAltitude] = useState("");
  const [products, setProducts] = useState<PendingProduct[]>([]);
  const [category, setCategory] = useState<EarthCategory | null>(null);
  const [product, setProduct] = useState<string | null>(null);
  const [variety, setVariety] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);
  const [productQuery, setProductQuery] = useState("");

  const productOptions = useMemo(() => {
    const source = category ? getProductsByCategory(category) : EARTH_PRODUCTS;
    return source.filter((item) => matchesSearch(productQuery, [item]));
  }, [category, productQuery]);

  const varietyOptions = useMemo(
    () => (product ? getProductVarieties(product) : []),
    [product]
  );

  const toggleDropdown = (which: Exclude<OpenDropdown, null>) => {
    setProductQuery("");
    setOpenDropdown((current) => (current === which ? null : which));
    if (openDropdown !== which) revealField("products");
  };
  const [savedFarmsCount, setSavedFarmsCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [region, setRegion] = useState<GreekRegionalUnit | "">(() => getGreekRegionalUnit(user.region));

  const handleAddProduct = () => {
    if (!product) return;

    setProducts((currentProducts) =>
      currentProducts.some((p) => p.name === product && p.variety === variety)
        ? currentProducts
        : [...currentProducts, { name: product, variety }]
    );
    setProduct(null);
    setVariety(null);
    setOpenDropdown(null);
  };

  const handleRemoveProduct = (index: number) => {
    setProducts((currentProducts) =>
      currentProducts.filter((_, productIndex) => productIndex !== index)
    );
  };

  const persistCurrentFarmIfEntered = async (): Promise<boolean> => {
    const cleanName = farmName.trim();
    const cleanRegion = region.trim();

    if (!cleanName) return false;

    if (!cleanRegion) {
      throw new Error(t("farmNameRegionRequired"));
    }

    const cleanAltitude = altitude.trim();
    const parsedAltitude = cleanAltitude ? Number(cleanAltitude) : null;

    if (cleanAltitude && (parsedAltitude === null || !Number.isFinite(parsedAltitude))) {
      throw new Error(t("altitudeMustBeNumber"));
    }

    const createdFarm = await api.createFarm({
      name: cleanName,
      region: cleanRegion,
      altitude_m: parsedAltitude,
    });

    const allProducts = [...products];
    if (product && !allProducts.some((p) => p.name === product && p.variety === variety)) {
      allProducts.push({ name: product, variety });
    }

    if (allProducts.length > 0 && createdFarm?.id) {
      await api.addFarmProductsBulk(
        createdFarm.id,
        allProducts.map((p) => ({ name: p.name, variety: p.variety }))
      );
    }

    setSavedFarmsCount((count) => count + 1);
    setFarmName("");
    setAltitude("");
    setProducts([]);
    setCategory(null);
    setProduct(null);
    setVariety(null);
    setOpenDropdown(null);

    return true;
  };

  const handleSaveAndAddAnotherFarm = async () => {
    setSaving(true);

    try {
      await persistCurrentFarmIfEntered();
      Alert.alert(t("success"), t("farmAddedMessage"));
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("farmSaveFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFinishOnboarding = async () => {
    setSaving(true);

    try {
      const farmSavedNow = await persistCurrentFarmIfEntered();

      if (savedFarmsCount === 0 && !farmSavedNow) {
        throw new Error(t("atLeastOneFarmRequired"));
      }

      const updatedUser = await api.updateMe({
        region: region.trim() || user.region || null,
        onboarding_completed: true,
      });

      onCompleted(updatedUser);
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("onboardingCompleteFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.flex}
      contentContainerStyle={styles.container}
      {...KEYBOARD_SCROLL_PROPS}
    >
      <View style={styles.hero}>
        <View style={styles.heroIcon}>
          <Text style={styles.heroEmoji}>🌱</Text>
        </View>
        <Text style={styles.kicker}>{t("farmerOnboardingKicker")}</Text>
        <Text style={styles.title}>{t("farmerOnboardingTitle")}</Text>
        <Text style={styles.subtitle}>{t("farmerOnboardingSubtitle")}</Text>
      </View>

      <View
        style={styles.card}
        onLayout={(event) => {
          cardYRef.current = event.nativeEvent.layout.y;
        }}
      >

        {savedFarmsCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {t("savedFarmsCountLabel")} {savedFarmsCount}
            </Text>
          </View>
        ) : null}

        <View style={styles.field} onLayout={trackField("name")}>
          <View style={styles.labelRow}>
            <Ionicons name="home-outline" size={16} color={uiTheme.colors.primary} />
            <Text style={styles.label}>{t("farmNameLabel")}</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder={t("farmNamePlaceholder")}
            placeholderTextColor="#9ca3af"
            value={farmName}
            onChangeText={setFarmName}
            onFocus={() => revealField("name")}
          />
        </View>

        <View style={styles.field} onLayout={trackField("region")}>
          <View style={styles.labelRow}>
            <Ionicons name="location-outline" size={16} color={uiTheme.colors.primary} />
            <Text style={styles.label}>{t("regionalUnitLabel")}</Text>
          </View>
          <GreekRegionalUnitDropdown
            value={region}
            onChange={(unit) => setRegion(unit)}
            placeholder={t("regionalUnitPlaceholder")}
            onOpen={() => revealField("region")}
          />
        </View>

        <View style={styles.field} onLayout={trackField("altitude")}>
          <View style={styles.labelRow}>
            <MaterialCommunityIcons name="image-filter-hdr" size={16} color={uiTheme.colors.primary} />
            <Text style={styles.label}>{t("altitudeOptionalLabel")}</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder={t("altitudePlaceholder")}
            placeholderTextColor="#9ca3af"
            value={altitude}
            onChangeText={setAltitude}
            keyboardType="numeric"
            onFocus={() => revealField("altitude")}
          />
        </View>

        <View style={styles.field} onLayout={trackField("products")}>
        <View style={styles.labelRow}>
          <Ionicons name="leaf-outline" size={16} color={uiTheme.colors.primary} />
          <Text style={styles.label}>{t("farmProductsOptionalLabel")}</Text>
        </View>
        {/* Category */}
        <Pressable
          style={styles.dropdown}
          onPress={() => toggleDropdown("category")}
          accessibilityRole="button"
          accessibilityState={{ expanded: openDropdown === "category" }}
        >
          <Text style={[styles.dropdownText, !category && styles.dropdownPlaceholder]}>
            {category
              ? `${getCategoryEmoji(category)} ${t(CATEGORY_TRANSLATION_KEYS[category])}`
              : t("productCategory")}
          </Text>
          <Ionicons
            name={openDropdown === "category" ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6b7280"
          />
        </Pressable>
        {openDropdown === "category" ? (
          <ScrollView
            style={styles.dropdownOptions}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {EARTH_CATEGORIES.map((item) => (
              <Pressable
                key={item}
                style={[styles.dropdownOption, item === category && styles.dropdownOptionActive]}
                onPress={() => {
                  if (item !== category) {
                    setProduct(null);
                    setVariety(null);
                  }
                  setCategory(item);
                  setOpenDropdown(null);
                }}
              >
                <Text style={[styles.dropdownOptionText, item === category && styles.dropdownOptionTextActive]}>
                  {getCategoryEmoji(item)} {t(CATEGORY_TRANSLATION_KEYS[item])}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {/* Product (searchable) */}
        <Pressable
          style={styles.dropdown}
          onPress={() => toggleDropdown("product")}
          accessibilityRole="button"
          accessibilityState={{ expanded: openDropdown === "product" }}
        >
          <Text style={[styles.dropdownText, !product && styles.dropdownPlaceholder]}>
            {product ? `${getProductEmoji(product)} ${product}` : t("productLabel")}
          </Text>
          <Ionicons
            name={openDropdown === "product" ? "chevron-up" : "chevron-down"}
            size={18}
            color="#6b7280"
          />
        </Pressable>
        {openDropdown === "product" ? (
          <>
            <View style={styles.searchBox}>
              <Ionicons name="search" size={18} color="#6b7280" />
              <TextInput
                style={styles.searchInput}
                value={productQuery}
                onChangeText={setProductQuery}
                placeholder={t("searchProductPlaceholder")}
                placeholderTextColor="#9ca3af"
                autoCorrect={false}
                autoCapitalize="none"
                onFocus={() => revealField("products")}
              />
              {productQuery ? (
                <Pressable onPress={() => setProductQuery("")} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color="#9ca3af" />
                </Pressable>
              ) : null}
            </View>
            <ScrollView
              style={styles.dropdownOptions}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
            >
              {productOptions.length === 0 ? (
                <Text style={styles.noResults}>{t("noProductsFound")}</Text>
              ) : null}
              {productOptions.map((item) => (
                <Pressable
                  key={item}
                  style={[styles.dropdownOption, item === product && styles.dropdownOptionActive]}
                  onPress={() => {
                    if (!category) setCategory(getCategoryForProduct(item) ?? null);
                    setProduct(item);
                    setVariety(null);
                    setProductQuery("");
                    setOpenDropdown(null);
                  }}
                >
                  <Text style={[styles.dropdownOptionText, item === product && styles.dropdownOptionTextActive]}>
                    {getProductEmoji(item)} {item}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* Variety */}
        {product && varietyOptions.length > 0 ? (
          <>
            <Pressable
              style={styles.dropdown}
              onPress={() => toggleDropdown("variety")}
              accessibilityRole="button"
              accessibilityState={{ expanded: openDropdown === "variety" }}
            >
              <Text style={[styles.dropdownText, !variety && styles.dropdownPlaceholder]}>
                {variety ?? t("varietyOptional")}
              </Text>
              <Ionicons
                name={openDropdown === "variety" ? "chevron-up" : "chevron-down"}
                size={18}
                color="#6b7280"
              />
            </Pressable>
            {openDropdown === "variety" ? (
              <ScrollView
                style={styles.dropdownOptions}
                nestedScrollEnabled
                keyboardShouldPersistTaps="handled"
              >
                <Pressable
                  style={[styles.dropdownOption, !variety && styles.dropdownOptionActive]}
                  onPress={() => {
                    setVariety(null);
                    setOpenDropdown(null);
                  }}
                >
                  <Text style={[styles.dropdownOptionText, !variety && styles.dropdownOptionTextActive]}>
                    {t("varietyNotSpecified")}
                  </Text>
                </Pressable>
                {varietyOptions.map((item) => (
                  <Pressable
                    key={item}
                    style={[styles.dropdownOption, item === variety && styles.dropdownOptionActive]}
                    onPress={() => {
                      setVariety(item);
                      setOpenDropdown(null);
                    }}
                  >
                    <Text style={[styles.dropdownOptionText, item === variety && styles.dropdownOptionTextActive]}>
                      {item}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
          </>
        ) : null}

        <Pressable
          style={[styles.addBtn, (!product || saving) && styles.btnDisabled]}
          onPress={handleAddProduct}
          disabled={!product || saving}
        >
          <Text style={styles.addBtnText}>{t("addFarmProductButton")}</Text>
        </Pressable>

        {products.length > 0 ? (
          <View style={styles.chipsWrap}>
            {products.map((item, index) => (
              <Pressable
                key={`${item.name}-${item.variety ?? ""}-${index}`}
                style={styles.chip}
                onPress={() => handleRemoveProduct(index)}
                disabled={saving}
              >
                <Text style={styles.chipText}>
                  {getProductEmoji(item.name)} {item.name}
                  {item.variety ? ` · ${item.variety}` : ""} ×
                </Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        </View>

        <Pressable
          style={[styles.secondaryBtn, saving && styles.btnDisabled]}
          onPress={handleSaveAndAddAnotherFarm}
          disabled={saving}
        >
          <Text style={styles.secondaryBtnText}>
            {t("saveAndAddFarmButton")}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.primaryBtn, saving && styles.btnDisabled]}
          onPress={handleFinishOnboarding}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {t("finishOnboarding")}
            </Text>
          )}
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  container: {
    flexGrow: 1,
    backgroundColor: uiTheme.colors.background,
    padding: 20,
    paddingBottom: 40,
    gap: 18,
  },
  hero: {
    alignItems: "center",
    gap: 6,
    paddingTop: 8,
  },
  heroIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  heroEmoji: {
    fontSize: 38,
    lineHeight: 46,
  },
  card: {
    backgroundColor: uiTheme.colors.surface,
    borderRadius: uiTheme.radius.card,
    padding: 20,
    gap: 14,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  field: {
    gap: 8,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  kicker: {
    fontSize: 12,
    fontWeight: "700",
    color: uiTheme.colors.primary,
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    lineHeight: 20,
    textAlign: "center",
    paddingHorizontal: 12,
  },
  badge: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: uiTheme.radius.control,
  },
  badgeText: {
    color: uiTheme.colors.primary,
    fontWeight: "600",
    fontSize: 13,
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
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  row: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  flexInput: {
    flex: 1,
  },
  addBtn: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
  },
  dropdown: {
    minHeight: 46,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surfaceSoft,
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  dropdownText: {
    flex: 1,
    fontSize: 15,
    color: uiTheme.colors.text,
  },
  dropdownPlaceholder: {
    color: "#9ca3af",
  },
  dropdownOptions: {
    maxHeight: 220,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surface,
  },
  dropdownOption: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  dropdownOptionActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  dropdownOptionText: {
    fontSize: 15,
    color: uiTheme.colors.text,
  },
  dropdownOptionTextActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
  searchBox: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surface,
    paddingHorizontal: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: uiTheme.colors.text,
    paddingVertical: 10,
  },
  noResults: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  addBtnText: {
    fontWeight: "700",
    color: uiTheme.colors.primary,
    fontSize: 13,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  chip: {
    backgroundColor: uiTheme.colors.primarySoft,
    borderRadius: uiTheme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    color: uiTheme.colors.primary,
    fontSize: 13,
    fontWeight: "500",
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: uiTheme.colors.primary,
    paddingVertical: 12,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 8,
  },
  secondaryBtnText: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 4,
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