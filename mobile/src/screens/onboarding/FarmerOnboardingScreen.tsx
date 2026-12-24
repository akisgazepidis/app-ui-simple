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
import * as Location from "expo-location";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  VISIBLE_EARTH_CATEGORIES,
  type EarthCategory,
  CATEGORY_TRANSLATION_KEYS,
} from "../../data/earthProductCategories";
import {
  VISIBLE_EARTH_PRODUCTS,
  getCategoryForProduct,
  getProductsByCategory,
} from "../../data/earthProducts";
import { getProductVarieties } from "../../data/earthProductVarieties";
import { getCategoryEmoji, getProductEmoji } from "../../data/earthProductIcons";
import { matchesSearch } from "../../utils/searchText";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import type { SellerType, User } from "../../types";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { getMunicipalities } from "../../data/greeceMunicipalities";
import { parseArea } from "../../utils/farmArea";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { getGreekRegionalUnit } from "../../data/greeceRegions";
import type { GreekRegionalUnit } from "../../data/greeceRegions";
import { uiTheme } from "../../theme/uiTheme";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";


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

  const [sellerType, setSellerType] = useState<SellerType>(user.seller_type ?? "FARMER");
  const [businessName, setBusinessName] = useState(user.business_name ?? "");
  const cooperative = sellerType === "COOPERATIVE";
  const [hasSorter, setHasSorter] = useState(user.has_sorter ?? false);
  const [farmName, setFarmName] = useState("");
  const [altitude, setAltitude] = useState("");
  const [area, setArea] = useState("");
  const [products, setProducts] = useState<PendingProduct[]>([]);
  const [category, setCategory] = useState<EarthCategory | null>(null);
  const [product, setProduct] = useState<string | null>(null);
  const [variety, setVariety] = useState<string | null>(null);
  const [openDropdown, setOpenDropdown] = useState<OpenDropdown>(null);
  const [productQuery, setProductQuery] = useState("");

  const productOptions = useMemo(() => {
    const source = category ? getProductsByCategory(category) : VISIBLE_EARTH_PRODUCTS;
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
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [locating, setLocating] = useState(false);
  const [region, setRegion] = useState<GreekRegionalUnit | "">(() => getGreekRegionalUnit(user.region));
  const [municipality, setMunicipality] = useState("");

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

  const sellerDetails = () =>
    cooperative
      ? { seller_type: sellerType, has_sorter: hasSorter, business_name: businessName.trim() }
      : { seller_type: sellerType, has_sorter: hasSorter };

  const persistCurrentFarmIfEntered = async (): Promise<boolean> => {
    const cleanName = farmName.trim();
    const cleanRegion = region.trim();

    if (!cleanName) return false;

    if (!cleanRegion) {
      throw new Error(t("farmNameRegionRequired"));
    }

    if (cooperative && !businessName.trim()) {
      throw new Error(t("cooperativeNameMissing"));
    }

    if (!hasSorter) {
      throw new Error(t("sorterRequired"));
    }

    // Saved before the first farm: creating it turns the selling side on.
    if (savedFarmsCount === 0) {
      await api.updateMe(sellerDetails());
    }

    const cleanAltitude = altitude.trim();
    const parsedAltitude = cleanAltitude ? Number(cleanAltitude) : null;

    if (cleanAltitude && (parsedAltitude === null || !Number.isFinite(parsedAltitude))) {
      throw new Error(t("altitudeMustBeNumber"));
    }

    const parsedArea = parseArea(area);
    if (Number.isNaN(parsedArea)) {
      throw new Error(t("areaInvalid"));
    }

    const parsedLat = latitude.trim() ? Number(latitude.replace(",", ".")) : undefined;
    const parsedLng = longitude.trim() ? Number(longitude.replace(",", ".")) : undefined;
    if (
      (parsedLat !== undefined && !(parsedLat >= -90 && parsedLat <= 90)) ||
      (parsedLng !== undefined && !(parsedLng >= -180 && parsedLng <= 180)) ||
      (parsedLat === undefined) !== (parsedLng === undefined)
    ) {
      throw new Error(t("farmLocationInvalid"));
    }

    const createdFarm = await api.createFarm({
      latitude: parsedLat,
      longitude: parsedLng,
      name: cleanName,
      region: cleanRegion,
      municipality: municipality || undefined,
      altitude_m: parsedAltitude,
      area_stremmata: parsedArea,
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
    setArea("");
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
        ...sellerDetails(),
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

        <View style={styles.field}>
          <Text style={styles.label}>{t("sellerTypeLabel")}</Text>
          <View style={styles.typeOptions} accessibilityRole="radiogroup">
            {(["FARMER", "COOPERATIVE"] as const).map((type) => {
              const selected = sellerType === type;
              return (
                <Pressable
                  key={type}
                  style={[styles.typeOption, selected && styles.typeOptionActive]}
                  onPress={() => setSellerType(type)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Ionicons
                    name={type === "COOPERATIVE" ? "people" : "person"}
                    size={18}
                    color={selected ? "#fff" : uiTheme.colors.primary}
                  />
                  <Text style={[styles.typeOptionText, selected && styles.typeOptionTextActive]}>
                    {t(type === "COOPERATIVE" ? "sellerTypeCooperative" : "sellerTypeFarmer")}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {cooperative ? (
          <View style={styles.field}>
            <View style={styles.labelRow}>
              <Ionicons name="business-outline" size={16} color={uiTheme.colors.primary} />
              <Text style={styles.label}>{t("cooperativeName")}</Text>
            </View>
            <TextInput
              style={styles.input}
              placeholder={t("cooperativeNamePlaceholder")}
              placeholderTextColor="#9ca3af"
              value={businessName}
              onChangeText={setBusinessName}
              maxLength={255}
            />
            <Text style={styles.typeHint}>{t("cooperativeFarmsHint")}</Text>
          </View>
        ) : null}

        <View style={styles.field}>
          <Pressable
            style={styles.labelRow}
            onPress={() => setHasSorter((value) => !value)}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: hasSorter }}
          >
            <Ionicons
              name={hasSorter ? "checkbox" : "square-outline"}
              size={22}
              color={uiTheme.colors.primary}
            />
            <Text style={styles.label}>{t("sorterLabel")}</Text>
          </Pressable>
          <Text style={styles.typeHint}>{t("sorterHint")}</Text>
        </View>

        {savedFarmsCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {t("savedFarmsCountLabel")} {savedFarmsCount}
            </Text>
          </View>
        ) : null}

        <View style={styles.field}>
          <View style={styles.labelRow}>
            <Ionicons name="navigate-outline" size={16} color={uiTheme.colors.primary} />
            <Text style={styles.label}>{t("farmLocationLabel")}</Text>
          </View>
          <Text style={styles.label}>{t("farmLocationHint")}</Text>
          <TextInput
            style={styles.input}
            placeholder={t("farmLatitude")}
            placeholderTextColor="#9ca3af"
            keyboardType="numbers-and-punctuation"
            value={latitude}
            onChangeText={setLatitude}
          />
          <TextInput
            style={styles.input}
            placeholder={t("farmLongitude")}
            placeholderTextColor="#9ca3af"
            keyboardType="numbers-and-punctuation"
            value={longitude}
            onChangeText={setLongitude}
          />
          <Pressable
            disabled={locating}
            onPress={async () => {
              setLocating(true);
              try {
                const permission = await Location.requestForegroundPermissionsAsync();
                if (!permission.granted) return;
                const position = await Location.getCurrentPositionAsync({});
                setLatitude(position.coords.latitude.toFixed(5));
                setLongitude(position.coords.longitude.toFixed(5));
              } catch {
                // The farmer can type the position by hand.
              } finally {
                setLocating(false);
              }
            }}
          >
            <Text style={styles.label}>{t("farmLocationUseGps")}</Text>
          </Pressable>
        </View>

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
            onChange={(unit) => {
              if (unit !== region) setMunicipality("");
              setRegion(unit);
            }}
            placeholder={t("regionalUnitPlaceholder")}
            onOpen={() => revealField("region")}
          />
        </View>

        <View style={styles.field}>
          <View style={styles.labelRow}>
            <Ionicons name="business-outline" size={16} color={uiTheme.colors.primary} />
            <Text style={styles.label}>{t("municipalityLabel")}</Text>
          </View>
          <GreekRegionalUnitDropdown
            value={municipality}
            onChange={setMunicipality}
            options={getMunicipalities(region)}
            placeholder={region ? t("municipalityChoose") : t("municipalityRegionFirst")}
            emptyText={region ? t("noMunicipalitiesFound") : t("municipalityRegionFirst")}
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

        <View style={styles.field}>
          <View style={styles.labelRow}>
            <MaterialCommunityIcons name="texture-box" size={16} color={uiTheme.colors.primary} />
            <Text style={styles.label}>{t("areaOptionalLabel")}</Text>
          </View>
          <TextInput
            style={styles.input}
            placeholder={t("areaPlaceholder")}
            placeholderTextColor="#9ca3af"
            value={area}
            onChangeText={(text) => setArea(sanitizeDecimalInput(text))}
            keyboardType="decimal-pad"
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
            {VISIBLE_EARTH_CATEGORIES.map((item) => (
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
  typeOptions: {
    gap: 8,
  },
  typeOption: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: uiTheme.radius.control,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  typeOptionActive: {
    backgroundColor: uiTheme.colors.primary,
    borderColor: uiTheme.colors.primary,
  },
  typeOptionText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  typeOptionTextActive: {
    color: "#fff",
  },
  typeHint: {
    fontSize: 13,
    lineHeight: 18,
    color: uiTheme.colors.muted,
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