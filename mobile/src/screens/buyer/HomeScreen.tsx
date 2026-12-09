import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { formatDate } from "../../utils/date";
import { Text, TextInput } from "../../components/FixedText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import FruitTreeIcon from "../../components/FruitTreeIcon";
import { api } from "../../api/client";
import {
  EARTH_CATEGORIES,
  EarthCategory,
} from "../../data/earthProductCategories";
import { getCategoryEmoji } from "../../data/earthProductIcons";
import CartButton from "../../components/CartButton";
import RoleToggle, { type AppMode } from "../../components/RoleToggle";
import { ProductIcon } from "../../components/ProductIcon";
import type { Batch, CatalogSearchItem, FarmerProfile, User } from "../../types";
import {
  useLanguage,
  type TranslationKey,
} from "../../i18n/LanguageContext";
import {
  isFarmerSaved,
  toggleSavedFarmer,
} from "./MyFarmersScreen";
import { uiTheme } from "../../theme/uiTheme";


interface BuyerCatalogScreenProps {
  user: User;
  onSelectProduct: (item: CatalogSearchItem) => void;
  onSelectBatch?: (batchId: number) => void;
  onSelectFarmer?: (farmerId: number, farmId?: number | null) => void;
  onOpenProfile?: () => void;
  onLogout: () => void | Promise<void>;
  onActivateFarmer?: () => void;
  onOpenCart?: () => void;
  /** Given only to farmers: shows the buyer/farmer switch. */
  mode?: AppMode;
  onChangeMode?: (mode: AppMode) => void;
  onSelectCategory?: (category: EarthCategory) => void;
  /** Opens the search results screen with the typed text. */
  onSubmitSearch?: (query: string) => void;
  /** A harvest card opens the results screen for its product. */
  onSelectHarvestProduct?: (productName: string) => void;
}

const CATEGORY_TRANSLATION_KEYS: Record<EarthCategory, TranslationKey> = {
  "Φρούτα": "categoryFruits",
  "Λαχανικά": "categoryVegetables",
  "Όσπρια": "categoryLegumes",
  "Δημητριακά": "categoryGrains",
  "Μπαχαρικά": "categorySpices",
  "Ελαιούχα": "categoryOilseeds",
  "Φαρμακευτικά": "categoryMedicinal",
  "Μανιτάρια": "categoryMushrooms",
};

const CATEGORY_PILL_GAP = 6;

function getInitials(name?: string | null, fallback = "ΠΡ"): string {
  if (!name) return fallback;

  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return initials || fallback;
}

export default function BuyerCatalogScreen({
  user,
  onOpenProfile,
  onSelectBatch,
  onSelectHarvestProduct,
  onSelectFarmer,
  onLogout,
  onActivateFarmer,
  onOpenCart,
  mode,
  onChangeMode,
  onSelectCategory,
  onSubmitSearch,
}: BuyerCatalogScreenProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const categoryPillWidth = Math.min(82, (width - 32 - CATEGORY_PILL_GAP*4) / 5);

  const [query, setQuery] = useState("");
  const [selectedCategory, setSelectedCategory] =
    useState<EarthCategory | null>(null);
  const [items, setItems] = useState<CatalogSearchItem[]>([]);
  const [allCatalogItems, setAllCatalogItems] =
    useState<CatalogSearchItem[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(false);
  const [savedFarmerIds, setSavedFarmerIds] = useState<Set<number>>(
    () => new Set()
  );

  const handleAccountPress = () => {
    if (onOpenProfile) {
      onOpenProfile();
      return;
    }

    Alert.alert(user.full_name, t("chooseAction"), [
      {
        text: t("logout"),
        style: "destructive",
        onPress: () => void onLogout(),
      },
      { text: t("cancel"), style: "cancel" },
    ]);
  };

  const runSearch = useCallback(
    async (searchTerm: string) => {
      const targetQ = searchTerm.trim();
      setLoading(true);

      try {
        const farmerProfilePromise: Promise<FarmerProfile | null> =
          user.farmer_enabled
            ? api.getFarmerProfile(user.id)
            : Promise.resolve(null);

        const [results, batchResults, farmerProfile] = await Promise.all([
          api.searchCatalog({ q: targetQ || undefined }),
          api.getBatches({ q: targetQ || undefined }),
          farmerProfilePromise,
        ]);

        const ownFarmIds = new Set(
          (farmerProfile?.farms ?? []).map((farm) => farm.id)
        );

        setItems(results);
        setBatches(
          batchResults.filter((batch) => !ownFarmIds.has(batch.farm_id))
        );

        if (!targetQ) {
          setAllCatalogItems(results);
        }
      } catch (err: any) {
        Alert.alert(t("error"), err?.message || t("searchFailed"));
      } finally {
        setLoading(false);
      }
    },
    [t, user.farmer_enabled, user.id]
  );

  useEffect(() => {
    void runSearch("");
  }, [runSearch]);

  const handleSubmitSearch = () => {
    const trimmed = query.trim();

    if (onSubmitSearch && trimmed) {
      onSubmitSearch(trimmed);
    } else {
      void runSearch(query);
    }
  };

  const handleSelectCategoryPill = (category: EarthCategory) => {
    setSelectedCategory((current) =>
      current === category ? null : category
    );
  };

  const farmerSuggestions = useMemo(() => {
    const source = (query.trim() ? items : allCatalogItems).filter(
      (item) => !user.farmer_enabled || item.farmer_id !== user.id
    );

    const seen = new Set<number>();
    const unique: CatalogSearchItem[] = [];

    for (const item of source) {
      if (seen.has(item.farmer_id)) continue;

      seen.add(item.farmer_id);
      unique.push(item);
      if (unique.length >= 10) break;
    }

    return unique;
  }, [query, items, allCatalogItems, user.farmer_enabled, user.id]);

  useEffect(() => {
    let isMounted = true;

    const loadSavedFarmers = async () => {
      try {
        const statuses = await Promise.all(
          farmerSuggestions.map(async (farmer) => ({
            farmerId: farmer.farmer_id,
            saved: await isFarmerSaved(user.id, farmer.farmer_id),
          }))
        );

        if (isMounted) {
          setSavedFarmerIds(
            new Set(
              statuses
                .filter((item) => item.saved)
                .map((item) => item.farmerId)
            )
          );
        }
      } catch (err) {
        if (isMounted) {
          Alert.alert(
            t("error"),
            err instanceof Error ? err.message : t("farmersLoadFailed")
          );
        }
      }
    };

    void loadSavedFarmers();

    return () => {
      isMounted = false;
    };
  }, [farmerSuggestions, user.id, t]);

  const handleToggleSavedFarmer = async (farmer: CatalogSearchItem) => {
    try {
      const saved = await toggleSavedFarmer(user.id, {
        farmerId: farmer.farmer_id,
        fullName: farmer.farmer_name,
        region: farmer.region,
        farmId: farmer.farm_id,
        avatarUrl: farmer.farmer_avatar_url ?? null,
      });

      setSavedFarmerIds((current) => {
        const next = new Set(current);

        if (saved) {
          next.add(farmer.farmer_id);
        } else {
          next.delete(farmer.farmer_id);
        }

        return next;
      });
    } catch (err) {
      Alert.alert(
        t("error"),
        err instanceof Error ? err.message : t("error")
      );
    }
  };

  // One card per product across all producers' open harvests: the total
  // kilos available, the lowest price and the earliest harvest date.
  const harvestProducts = useMemo(() => {
    const byProduct = new Map<
      string,
      { productName: string; totalKg: number; lowestPrice: number; earliestDate: string }
    >();
    for (const batch of batches) {
      if (batch.status !== "OPEN") continue;
      const price = Number(batch.starting_price_per_kg ?? 0);
      const kg = Number(batch.remaining_quantity_kg ?? 0);
      const date = batch.harvest_date ?? "";
      const current = byProduct.get(batch.product_name);
      if (!current) {
        byProduct.set(batch.product_name, {
          productName: batch.product_name,
          totalKg: kg,
          lowestPrice: price,
          earliestDate: date,
        });
      } else {
        current.totalKg += kg;
        current.lowestPrice = Math.min(current.lowestPrice, price);
        if (date && (!current.earliestDate || date < current.earliestDate)) {
          current.earliestDate = date;
        }
      }
    }
    return [...byProduct.values()].slice(0, 10);
  }, [batches]);

  const renderHarvestProductCard = (
    product: (typeof harvestProducts)[number]
  ) => (
    <Pressable
      key={`harvest-${product.productName}`}
      style={styles.batchCard}
      onPress={() => onSelectHarvestProduct?.(product.productName)}
    >
      <View style={styles.batchRow}>
        <View style={styles.batchIconBox}>
          <ProductIcon name={product.productName} style={styles.batchIconText} />
        </View>

        <View style={styles.batchInfoCol}>
          <Text style={styles.suggestionProduct} numberOfLines={1}>
            {product.productName}
          </Text>

          <Text style={styles.batchPriceText} numberOfLines={1}>
            {t("priceFrom")} {product.lowestPrice.toFixed(2)} €/kg
          </Text>

          <Text style={styles.suggestionMeta} numberOfLines={1}>
            {product.earliestDate
              ? `${formatDate(product.earliestDate)} - ${t("today")}`
              : "\u00A0"}
          </Text>
          <Text style={styles.suggestionMeta} numberOfLines={1}>
            {Number(product.totalKg.toFixed(2))} kg
          </Text>
        </View>
      </View>
    </Pressable>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 16) + 24,
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topActionRow}>
        {mode && onChangeMode ? (
          <RoleToggle mode={mode} onChange={onChangeMode} />
        ) : (
          <View />
        )}
        <View style={styles.topActions}>
          {onOpenCart ? <CartButton onPress={onOpenCart} /> : null}
          <Pressable
            style={styles.accountIconBtn}
            onPress={handleAccountPress}
            accessibilityLabel={t("settings")}
            hitSlop={8}
          >
            <Ionicons name="person-outline" size={20} color={uiTheme.colors.primary} />
          </Pressable>
        </View>
      </View>

      {!user.farmer_enabled && onActivateFarmer && (
        <Pressable
          style={styles.activateFarmerCard}
          onPress={onActivateFarmer}
          accessibilityRole="button"
        >
          <View style={styles.activateFarmerIcon}>
            <FruitTreeIcon size={34} />
          </View>
          <View style={styles.activateFarmerText}>
            <Text style={styles.activateFarmerTitle}>
              {t("activateFarmerTitle")}
            </Text>
            <Text style={styles.activateFarmerDescription}>
              {t("activateFarmerDescription")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#ffffff" />
        </Pressable>
      )}

      <View style={styles.searchCard}>
        <View style={styles.searchRow}>
          <TextInput
            style={[styles.input, styles.searchInput]}
            placeholder={t("catalogSearchPlaceholder")}
            placeholderTextColor={uiTheme.colors.muted}
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              if (selectedCategory && text.trim().length > 0) {
                setSelectedCategory(null);
              }
            }}
            onSubmitEditing={handleSubmitSearch}
            returnKeyType="search"
            keyboardType="default"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          <Pressable
            style={[styles.searchBtn, loading && styles.btnDisabled]}
            onPress={handleSubmitSearch}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="search" size={19} color="#fff" />
            )}
          </Pressable>
        </View>
      </View>

      <View style={styles.sectionBlock}>
        <ScrollView
          horizontal
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pillsRow}
        >
          {EARTH_CATEGORIES.map((category) => {
            const active = selectedCategory === category;

            return (
              <Pressable
                key={category}
                style={[
                  styles.productPill, 
                  { width: categoryPillWidth },
                  active && styles.productPillActive
                ]}
                onPress={() => {
                  if (onSelectCategory) {
                    onSelectCategory(category);
                  } else {
                    handleSelectCategoryPill(category);
                  }
                }}
                accessibilityRole="button"
                accessibilityLabel={t(CATEGORY_TRANSLATION_KEYS[category])}
                accessibilityState={{ selected: active }}
              >
                <Text style={styles.categoryIcon}>
                  {getCategoryEmoji(category)}
                </Text>
                <Text
                  style={[
                    styles.productPillText,
                    active && styles.productPillTextActive,
                  ]}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.75}
                >
                  {t(CATEGORY_TRANSLATION_KEYS[category])}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#15803d" style={styles.loader} />
      ) : farmerSuggestions.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t("noProducerSuggestions")}</Text>
        </View>
      ) : (
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>{t("producerSuggestions")}</Text>

          <ScrollView
            horizontal
            nestedScrollEnabled
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.suggestionsRow}
          >
            {farmerSuggestions.map((suggestion) => {
              const coverUri = suggestion.farmer_cover_url || null;
              const isSaved = savedFarmerIds.has(suggestion.farmer_id);

              return (
                <View
                  key={`sug-${suggestion.farmer_id}`}
                  style={styles.suggestionCard}
                >
                  <Pressable
                    style={styles.suggestionCardContent}
                    onPress={() =>
                      onSelectFarmer?.(
                        suggestion.farmer_id,
                        suggestion.farm_id
                      )
                    }
                  >
                    <View style={styles.suggestionTopRow}>
                      {coverUri ? (
                        <Image
                          source={{ uri: coverUri }}
                          style={styles.farmerAvatarSquare}
                        />
                      ) : (
                        <View style={styles.farmerAvatarFallback}>
                          <Text style={styles.farmerAvatarInitials}>
                            {getInitials(
                              suggestion.farmer_name,
                              t("farmerInitials")
                            )}
                          </Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.suggestionBottomBlock}>
                      <Text style={styles.suggestionFarmer} numberOfLines={1}>
                        {suggestion.farmer_name}
                      </Text>
                        <Text
                          style={[styles.suggestionMeta, styles.farmerRegion]}
                          numberOfLines={1}
                        >
                          {suggestion.region}
                        </Text>
                    </View>
                  </Pressable>

                  <Pressable
                    style={styles.favoriteButton}
                    onPress={() => void handleToggleSavedFarmer(suggestion)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isSaved
                        ? t("removeSavedFarmer")
                        : t("farmerSaveAccessibility")
                    }
                    accessibilityState={{ selected: isSaved }}
                    hitSlop={8}
                  >
                    <Ionicons
                      name={isSaved ? "heart" : "heart-outline"}
                      size={20}
                      color={isSaved ? "#dc2626" : uiTheme.colors.primary}
                    />
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {!loading && (
        <View style={styles.sectionBlock}>
          <Text style={styles.sectionTitle}>{t("harvests")}</Text>

          {harvestProducts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>{t("noHarvests")}</Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.batchesRow}
            >
              {harvestProducts.map(renderHarvestProductCard)}
            </ScrollView>
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    paddingHorizontal: 16,
    gap: 14,
  },
  searchCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.control,
    padding: 6,
    elevation: 0,
  },
  searchRow: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  input: {
    borderWidth: 0,
    backgroundColor: "transparent",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: uiTheme.colors.text,
  },
  searchInput: {
    flex: 1,
  },
  searchBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: uiTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBtnText: {
    color: "#ffffff",
    fontWeight: "700",
    fontSize: 14,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  sectionBlock: {
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  pillsRow: {
    gap: CATEGORY_PILL_GAP,
    paddingVertical: 2,
  },
  productPill: {
    width: 82,
    height: 126,
    borderRadius: 16,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  categoryIcon: {
    fontSize: 42,
  },
  productPillActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  productPillText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1f2937",
    textAlign: "center",
  },
  productPillTextActive: {
    color: uiTheme.colors.primary,
  },
  suggestionsRow: {
    gap: 6,
    paddingRight: 4,
  },
  suggestionCard: {
    position: "relative",
    width: 218,
    backgroundColor: "transparent",
    borderRadius: uiTheme.radius.card,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderWidth: 0,
    elevation: 0,
  },
  suggestionCardContent: {
    width: 210,
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: uiTheme.colors.surface,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
  },
  favoriteButton: {
    position: "absolute",
    top: 16,
    right: 9,
    width: 25,
    height: 25,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.surface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0,
    elevation: 1,
    zIndex: 1,
  },
  suggestionTopRow: {
    flexDirection: "row",
  },
  farmerAvatarSquare: {
    width: "100%",
    height: 130,
  },
  farmerAvatarFallback: {
    width: "100%",
    height: 130,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  farmerAvatarInitials: {
    fontSize: 13,
    fontWeight: "700",
    color: "#15803d",
  },
  batchIconBox: {
    width: "100%",
    height: 135,
    borderRadius: 0,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  batchIconText: {
    marginTop: 26,
    fontSize: 60,
    lineHeight: 70,
    textAlign: "center",
    textAlignVertical: "center",
  },
  farmerRegion: {
    fontSize: 12,
  },
  suggestionBottomBlock: {
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  suggestionProduct: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  suggestionFarmer: {
    fontSize: 14,
    fontWeight: "600",
    color: "#374151",
  },
  batchPriceText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#15803d",
  },
  suggestionMeta: {
    fontSize: 11,
    color: "#6b7280",
    marginTop: 1,
  },
  loader: {
    marginTop: 20,
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
  },
  emptyText: {
    color: "#6b7280",
    fontSize: 14,
  },
  batchesRow: {
    gap: 6,
    paddingRight: 4,
  },
  batchCard: {
    width: 144,
    backgroundColor: "transparent",
    borderRadius: uiTheme.radius.card,
    paddingVertical: 10,
    paddingHorizontal: 4,
    justifyContent: "flex-start",
    borderWidth: 0,
    elevation: 0,
  },
  batchRow: {
    flexDirection: "column",
    alignItems: "stretch",
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: uiTheme.colors.surface,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
  },
  batchInfoCol: {
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  batchHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  topActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  topActionRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  accountIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.primarySoft,
    borderWidth: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  activateFarmerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: 16,
    backgroundColor: uiTheme.colors.primary,
    shadowColor: uiTheme.colors.primary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  activateFarmerIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
  },
  activateFarmerText: {
    flex: 1,
    gap: 4,
  },
  activateFarmerTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#ffffff",
  },
  activateFarmerDescription: {
    fontSize: 13,
    color: "rgba(255, 255, 255, 0.88)",
  },
  batchVarietyText: {
    fontSize: 11,
    color: "#6b7280",
  },
});