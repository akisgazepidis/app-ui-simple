import { buyableKg } from "../../utils/purchaseRules";
import React, { useEffect, useMemo, useState } from "react";
import { placeLabel } from "../../data/greeceMunicipalities";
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
import { Text } from "../../components/FixedText";
import { Ionicons } from "@expo/vector-icons";
import { HeaderBackButton } from "@react-navigation/elements";
import { api } from "../../api/client";
import { VISIBLE_EARTH_CATEGORIES, type EarthCategory, CATEGORY_TRANSLATION_KEYS, categoryTileLabel } from "../../data/earthProductCategories";
import {
  getCategoryForProduct,
  getProductsByCategory,
} from "../../data/earthProducts";
import {
  gradeBackground,
  PRODUCT_COVER_BACKGROUND,
} from "../../components/QualityBadge";
import { batchClassText, batchSizeText } from "../../utils/batchLabels";
import CartButton from "../../components/CartButton";
import VerifiedBadge from "../../components/VerifiedBadge";
import CooperativeBadge from "../../components/CooperativeBadge";
import CertificationBadges from "../../components/CertificationBadges";
import { CategoryIcon, ProductIcon } from "../../components/ProductIcon";
import { useLanguage } from "../../i18n/LanguageContext";
import type { Batch, CatalogSearchItem } from "../../types";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uiTheme } from "../../theme/uiTheme";
import { matchesSearch, normalizeSearchText } from "../../utils/searchText";


function getInitials(name: string, fallback: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  return initials || fallback;
}

const sameProduct = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();

interface FarmerResult {
  farmerId: number;
  farmId: number;
  name: string;
  coverUrl?: string | null;
  region: string;
  products: string[];
  verified: boolean;
  cooperative: boolean;
}

const GRID_GAP = 10;
const SCREEN_PADDING = 16;

interface CategoryHarvestsScreenProps {
  /** Category opened from the home carousel. Null when opened from search. */
  initialCategory: EarthCategory | null;
  /**
   * Text typed in the home search bar. When set, the screen lists the
   * farmers that match it instead of harvests.
   */
  searchQuery?: string;
  /** Product opened from a harvest card on home: shown already selected. */
  initialProduct?: string;
  onBack: () => void;
  onOpenSettings: () => void;
  onOpenCart?: () => void;
  /** The tapped category's product from that farmer: choose harvest, quality and size first. */
  onChooseHarvest: (batches: Batch[], initialBatchId?: number) => void;
  onSelectFarmer?: (farmerId: number, farmId?: number | null) => void;
  /** The signed-in user: their own profile and harvests are left out. */
  currentUserId?: number;
}

export default function CategoryHarvestsScreen({
  initialCategory,
  searchQuery,
  initialProduct,
  onBack,
  onOpenSettings,
  onOpenCart,
  onChooseHarvest,
  onSelectFarmer,
  currentUserId,
}: CategoryHarvestsScreenProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const gridCardWidth = (windowWidth - SCREEN_PADDING * 2 - GRID_GAP) / 2;

  const [category, setCategory] = useState<EarthCategory | null>(
    initialCategory ??
      (initialProduct ? getCategoryForProduct(initialProduct) ?? null : null)
  );
  const [selectedProduct, setSelectedProduct] = useState<string | null>(
    initialProduct ?? null
  );
  // The typed search text filters the results until the user picks a
  // category or product here; from then on those pills drive the results.
  const [textQuery, setTextQuery] = useState(searchQuery?.trim() ?? "");
  const [organicOnly, setOrganicOnly] = useState(false);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [catalogItems, setCatalogItems] = useState<CatalogSearchItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        // Filter on the device so Greek accents and case don't matter.
        const [results, allBatches] = await Promise.all([
          api.searchCatalog({}),
          api.getBatches(),
        ]);
        if (!cancelled) {
          // Leave out the user's own farms: you don't shop from yourself.
          const myFarmIds = new Set(
            results
              .filter((item) => item.farmer_id === currentUserId)
              .map((item) => item.farm_id)
          );
          setCatalogItems(
            results.filter((item) => item.farmer_id !== currentUserId)
          );
          setBatches(
            allBatches.filter(
              (batch) => batch.status === "OPEN" && !myFarmIds.has(batch.farm_id)
            )
          );
        }
      } catch (error) {
        if (!cancelled) {
          Alert.alert(
            t("error"),
            error instanceof Error ? error.message : t("searchFailed")
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [t, currentUserId]);

  // --- Search mode: catalog entries that match the typed text -------------
  const matchingItems = useMemo(() => {
    if (!textQuery) return catalogItems;

    return catalogItems.filter((item) => {
      const itemCategory = getCategoryForProduct(item.product_name);

      return matchesSearch(textQuery, [
        item.farmer_name,
        item.farm_name,
        item.region,
        item.municipality,
        item.product_name,
        itemCategory,
        itemCategory ? t(CATEGORY_TRANSLATION_KEYS[itemCategory]) : null,
      ]);
    });
  }, [catalogItems, textQuery, t]);

  const products = useMemo(() => {
    if (!textQuery) {
      return category ? getProductsByCategory(category) : [];
    }

    // In search mode, offer only the products the results actually have.
    const seen = new Map<string, string>();
    for (const item of matchingItems) {
      if (category && getCategoryForProduct(item.product_name) !== category) {
        continue;
      }
      const key = normalizeSearchText(item.product_name);
      if (!seen.has(key)) seen.set(key, item.product_name);
    }
    return [...seen.values()];
  }, [textQuery, category, matchingItems]);

  const farmers = useMemo<FarmerResult[]>(() => {
    const byFarmer = new Map<number, FarmerResult>();

    for (const item of matchingItems) {
      if (category && getCategoryForProduct(item.product_name) !== category) {
        continue;
      }
      if (selectedProduct && !sameProduct(item.product_name, selectedProduct)) {
        continue;
      }
      if (organicOnly && !item.product_certifications?.includes("ORGANIC")) {
        continue;
      }

      const existing = byFarmer.get(item.farmer_id);
      if (existing) {
        if (!existing.products.some((p) => sameProduct(p, item.product_name))) {
          existing.products.push(item.product_name);
        }
      } else {
        byFarmer.set(item.farmer_id, {
          farmerId: item.farmer_id,
          farmId: item.farm_id,
          name: item.farmer_name,
          coverUrl: item.farmer_cover_url,
          region: placeLabel(item.region, item.municipality),
          products: [item.product_name],
          verified: !!item.farmer_verified,
          cooperative: item.farmer_seller_type === "COOPERATIVE",
        });
      }
    }

    return [...byFarmer.values()];
  }, [matchingItems, category, selectedProduct, organicOnly]);

  // --- Search mode: harvests related to the typed text --------------------
  const farmInfoById = useMemo(() => {
    const map = new Map<number, CatalogSearchItem>();
    for (const item of catalogItems) {
      if (!map.has(item.farm_id)) map.set(item.farm_id, item);
    }
    return map;
  }, [catalogItems]);

  const searchBatches = useMemo(() => {
    return batches.filter((batch) => {
      const batchCategory = getCategoryForProduct(batch.product_name);
      if (category && batchCategory !== category) return false;
      if (selectedProduct && !sameProduct(batch.product_name, selectedProduct)) {
        return false;
      }
      if (organicOnly && !batch.product_certifications?.includes("ORGANIC")) {
        return false;
      }

      if (!textQuery) return true;

      const farm = farmInfoById.get(batch.farm_id);
      return matchesSearch(textQuery, [
        batch.product_name,
        batch.variety,
        farm?.farm_name,
        farm?.farmer_name,
        farm?.region,
        farm?.municipality,
        batchCategory,
        batchCategory ? t(CATEGORY_TRANSLATION_KEYS[batchCategory]) : null,
      ]);
    });
  }, [batches, category, selectedProduct, organicOnly, farmInfoById, textQuery, t]);

  const handleSelectCategory = (nextCategory: EarthCategory) => {
    setTextQuery("");
    // A second tap on the selected category clears the filter.
    setCategory((current) => (current === nextCategory ? null : nextCategory));
    setSelectedProduct(null);
  };

  const handleSelectProduct = (product: string) => {
    setTextQuery("");
    // Keep the product's category selected so its pill stays on screen.
    setCategory((current) => current ?? getCategoryForProduct(product) ?? null);
    setSelectedProduct((current) => (current === product ? null : product));
  };

  const title = textQuery
    ? `“${textQuery}”`
    : selectedProduct
      ? selectedProduct
      : category
        ? t(CATEGORY_TRANSLATION_KEYS[category])
        : "";

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={styles.headerSide}>
          <HeaderBackButton
            tintColor={uiTheme.colors.primary}
            displayMode="minimal"
            onPress={onBack}
          />
        </View>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {title}
        </Text>

        <View style={styles.headerRight}>
          {onOpenCart ? <CartButton onPress={onOpenCart} /> : null}
          <Pressable
            style={styles.headerButton}
            onPress={onOpenSettings}
            accessibilityRole="button"
            accessibilityLabel={t("settings")}
          >
            <Ionicons name="person-outline" size={22} color="#111827" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.horizontalRow}
        >
          {VISIBLE_EARTH_CATEGORIES.map((item) => {
            const active = item === category;

            return (
              <Pressable
                key={item}
                style={[styles.categoryCard, active && styles.activeCard]}
                onPress={() => handleSelectCategory(item)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                accessibilityLabel={t(CATEGORY_TRANSLATION_KEYS[item])}
              >
                <CategoryIcon category={item} style={styles.categoryIcon} />
                <Text
                  style={[styles.categoryText, active && styles.activeText]}
                  numberOfLines={2}
                >
                  {categoryTileLabel(t(CATEGORY_TRANSLATION_KEYS[item]))}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {products.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalRow}
          >
            {products.map((product) => {
              const active = selectedProduct === product;

              return (
                <Pressable
                  key={product}
                  style={[styles.productCard, active && styles.activeCard]}
                  onPress={() => handleSelectProduct(product)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <ProductIcon name={product} style={styles.productIcon} />
                  <Text
                    style={[styles.productText, active && styles.activeText]}
                    numberOfLines={2}
                  >
                    {product}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        <Pressable
          style={[styles.organicChip, organicOnly && styles.organicChipActive]}
          onPress={() => setOrganicOnly((current) => !current)}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: organicOnly }}
        >
          <Ionicons
            name={organicOnly ? "leaf" : "leaf-outline"}
            size={15}
            color={organicOnly ? "#FFFFFF" : uiTheme.colors.primary}
          />
          <Text style={[styles.organicChipText, organicOnly && styles.organicChipTextActive]}>
            {t("organicOnly")}
          </Text>
        </Pressable>

        {loading ? (
          <ActivityIndicator size="large" color="#15803d" />
        ) : (
          <>
            <Text style={styles.sectionTitle}>{t("producers")}</Text>

            {farmers.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>{t("noFarmersFound")}</Text>
              </View>
            ) : (
              <View style={styles.grid}>
                {farmers.map((farmer) => (
                  <Pressable
                    key={farmer.farmerId}
                    style={[styles.gridCard, { width: gridCardWidth }]}
                    onPress={() => onSelectFarmer?.(farmer.farmerId, farmer.farmId)}
                    accessibilityRole="button"
                  >
                    {farmer.coverUrl ? (
                      <Image
                        source={{ uri: farmer.coverUrl }}
                        style={styles.gridCover}
                      />
                    ) : (
                      <View style={[styles.gridCover, styles.gridCoverFallback]}>
                        <Text style={styles.farmerInitials}>
                          {getInitials(farmer.name, t("farmerInitials"))}
                        </Text>
                      </View>
                    )}

                    <View style={styles.gridInfo}>
                      <View style={styles.nameRow}>
                        <Text style={[styles.gridTitle, styles.titleShrink]} numberOfLines={1}>
                          {farmer.name}
                        </Text>
                        {farmer.cooperative ? <CooperativeBadge compact /> : null}
                        {farmer.verified ? <VerifiedBadge compact /> : null}
                      </View>
                      <Text style={styles.gridMeta} numberOfLines={1}>
                        {farmer.region}
                      </Text>
                      <View style={styles.gridProducts}>
                        {farmer.products.map((product) => (
                          <ProductIcon
                            key={product}
                            name={product}
                            style={styles.gridProductIcon}
                          />
                        ))}
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}

            <Text style={[styles.sectionTitle, styles.sectionSpaced]}>
              {t("harvests")}
            </Text>

            {searchBatches.length === 0 ? (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyText}>{t("noHarvests")}</Text>
              </View>
            ) : (
              <View style={styles.grid}>
                {searchBatches.map((batch) => (
                  <Pressable
                    key={batch.id}
                    style={[styles.gridCard, { width: gridCardWidth }]}
                    onPress={() =>
                      onChooseHarvest(
                        batches.filter(
                          (other) =>
                            other.farm_id === batch.farm_id &&
                            other.product_name === batch.product_name &&
                            (other.variety ?? "") === (batch.variety ?? "")
                        ),
                        batch.id
                      )
                    }
                    accessibilityRole="button"
                  >
                    <View
                      style={[
                        styles.gridCover,
                        styles.gridBatchCover,
                        styles.gridCoverFallback,
                        { backgroundColor: PRODUCT_COVER_BACKGROUND },
                      ]}
                    >
                      <ProductIcon name={batch.product_name} style={styles.gridBatchIcon} />
                      <Text style={styles.gridCoverPrice} numberOfLines={1}>
                        {selectedProduct ? "" : `${t("priceFrom")} `}
                        {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
                      </Text>
                      <CertificationBadges
                        codes={batch.product_certifications}
                        style={styles.gridCertBadges}
                      />
                      <View style={styles.gridFarmBadgeWrap}>
                        <View style={styles.gridFarmBadge}>
                          {batch.farmer_seller_type === "COOPERATIVE" ? <CooperativeBadge compact /> : null}
                          {batch.farmer_verified ? <VerifiedBadge compact /> : null}
                          <Text style={styles.gridFarmBadgeText} numberOfLines={2}>
                            {farmInfoById.get(batch.farm_id)?.farm_name ??
                              `${t("farm")} #${batch.farm_id}`}
                          </Text>
                        </View>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.gridInfo,
                        { backgroundColor: gradeBackground(batch.quality_grade) },
                      ]}
                    >
                      <Text style={[styles.gridTitle, styles.gridBatchTitle]} numberOfLines={1}>
                        {batch.product_name}
                      </Text>
                      <Text style={[styles.gridMeta, styles.gridVariety]} numberOfLines={1}>
                        {batch.variety ? `${t("variety")}: ${batch.variety}` : "\u00A0"}
                      </Text>
                      <Text style={styles.gridQuality} numberOfLines={1}>
                        {batchClassText(batch, t)
                          ? `${t("quality")}: ${batchClassText(batch, t)}`
                          : "\u00A0"}
                      </Text>
                      <Text style={[styles.gridMeta, styles.gridVariety]} numberOfLines={1}>
                        {batchSizeText(batch, t) || "\u00A0"}
                      </Text>
                      <View style={[styles.titleRow, styles.gridDateRow]}>
                        <Text style={[styles.gridMeta, styles.titleShrink]} numberOfLines={1}>
                          {formatDate(batch.harvest_date) || "\u00A0"}
                        </Text>
                        <Text style={styles.gridMeta} numberOfLines={1}>
                          {buyableKg(batch).toFixed(2)} kg
                        </Text>
                      </View>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  header: {
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: uiTheme.colors.background,
  },
  headerButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  headerRight: {
    width: 88,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 10,
  },
  headerSide: {
    width: 88,
    marginLeft: -8,
    alignItems: "flex-start",
    justifyContent: "center",
  },
  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontSize: 17,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  horizontalRow: {
    gap: 8,
    paddingVertical: 2,
  },
  // Icons start at the same height whether the label takes one line or two.
  categoryCard: {
    width: 98,
    height: 138,
    padding: 6,
    paddingTop: 18,
    borderRadius: uiTheme.radius.card,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 5,
  },
  categoryIcon: {
    fontSize: 42,
  },
  categoryText: {
    fontSize: 14,
    lineHeight: 18,
    minHeight: 36,
    fontWeight: "600",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  productCard: {
    width: 98,
    height: 114,
    padding: 6,
    borderRadius: uiTheme.radius.card,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  productIcon: {
    fontSize: 44,
  },
  productText: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  activeCard: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  activeText: {
    color: uiTheme.colors.primary,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  emptyCard: {
    padding: 16,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  emptyText: {
    color: uiTheme.colors.muted,
    fontSize: 14,
  },
  batchCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: uiTheme.radius.card,
    backgroundColor: "transparent",
  },
  batchIconBox: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  batchIcon: {
    fontSize: 42,
  },
  farmerAvatar: {
    width: 76,
    height: 76,
    borderRadius: 38,
  },
  farmerInitials: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  batchInfo: {
    flex: 1,
    gap: 4,
  },
  batchName: {
    color: uiTheme.colors.text,
    fontSize: 15,
    fontWeight: "700",
  },
  batchMeta: {
    color: uiTheme.colors.muted,
    fontSize: 12,
  },
  sectionSpaced: {
    marginTop: 10,
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: GRID_GAP,
  },
  gridCard: {
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: uiTheme.colors.surface,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
  },
  gridCover: {
    width: "100%",
    height: 130,
  },
  gridDateRow: {
    marginTop: 8,
  },
  gridCoverFallback: {
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  gridBatchIcon: {
    marginTop: 18,
    fontSize: 56,
    lineHeight: 66,
  },
  gridBatchTitle: {
    fontSize: 17,
  },
  gridVariety: {
    fontSize: 12,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  gridQuality: {
    fontSize: 12,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  // Bottom right of the cover; the certification badges take the bottom left.
  gridCoverPrice: {
    position: "absolute",
    right: 8,
    bottom: 7,
    maxWidth: "60%",
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  // Taller than the farmer cards, to leave room for the price and badges row.
  gridBatchCover: {
    height: 156,
  },
  gridCertBadges: {
    position: "absolute",
    bottom: 6,
    left: 6,
    right: "42%",
  },
  organicChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.surface,
  },
  organicChipActive: {
    backgroundColor: uiTheme.colors.primary,
  },
  organicChipText: {
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  organicChipTextActive: {
    color: "#FFFFFF",
  },
  gridFarmBadgeWrap: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    alignItems: "flex-start",
  },
  gridFarmBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
    overflow: "hidden",
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  gridFarmBadgeText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "700",
    color: "#15803d",
  },
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  gridInfo: {
    gap: 3,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 6,
  },
  titleShrink: {
    flexShrink: 1,
  },
  gridTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  gridMeta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  gridProducts: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    marginTop: 4,
    overflow: "hidden",
  },
  gridProductIcon: {
    fontSize: 18,
    lineHeight: 22,
  },
});
