import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import {
  EARTH_CATEGORIES,
  EarthCategory,
} from "../../data/earthProductCategories";
import { getCategoryEmoji, getProductEmoji } from "../../data/earthProductIcons";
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
  onSelectCategory?: (category: EarthCategory) => void;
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
  onSelectFarmer,
  onLogout,
  onActivateFarmer,
  onSelectCategory,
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

  const handleSelectCategoryPill = (category: EarthCategory) => {
    setSelectedCategory((current) =>
      current === category ? null : category
    );
  };

  const farmNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of allCatalogItems) {
      map.set(item.farm_id, item.farm_name);
    }
    return map;
  }, [allCatalogItems]);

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

  const visibleBatches = useMemo(
    () => batches.filter((batch) => batch.status === "OPEN").slice(0, 10),
    [batches]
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
        <View />
        <Pressable
          style={styles.accountIconBtn}
          onPress={handleAccountPress}
          accessibilityLabel={t("settings")}
          hitSlop={8}
        >
          <Ionicons name="person-outline" size={20} color={uiTheme.colors.primary} />
        </Pressable>
      </View>

      {!user.farmer_enabled && onActivateFarmer && (
        <Pressable
          style={styles.activateFarmerCard}
          onPress={onActivateFarmer}
          accessibilityRole="button"
        >
          <Ionicons name="leaf-outline" size={24} color="#15803d" />
          <View style={styles.activateFarmerText}>
            <Text style={styles.activateFarmerTitle}>
              {t("activateFarmerTitle")}
            </Text>
            <Text style={styles.activateFarmerDescription}>
              {t("activateFarmerDescription")}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color="#15803d" />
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
            onSubmitEditing={() => void runSearch(query)}
            returnKeyType="search"
          />
          <Pressable
            style={[styles.searchBtn, loading && styles.btnDisabled]}
            onPress={() => void runSearch(query)}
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
                  numberOfLines={2}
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
              const avatarUri =
                (suggestion as any).farmer_avatar_url ||
                (suggestion as any).avatar_url ||
                null;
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
                      {avatarUri ? (
                        <Image
                          source={{ uri: avatarUri }}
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
                        <Text style={styles.suggestionMeta} numberOfLines={1}>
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

          {visibleBatches.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>{t("noHarvests")}</Text>
            </View>
          ) : (
            <ScrollView
              horizontal
              nestedScrollEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.suggestionsRow}
            >
              {visibleBatches.map((batch) => (
                <Pressable
                  key={`batch-${batch.id}`}
                  style={styles.batchCard}
                  onPress={() => onSelectBatch?.(batch.id)}
                >
                  <View style={styles.batchRow}>
                    <View style={styles.batchIconBox}>
                      <Text style={styles.batchIconText}>
                        {getProductEmoji(batch.product_name)}
                      </Text>
                    </View>

                    <View style={styles.batchInfoCol}>
                      <View style={styles.batchHeaderRow}>
                        <Text style={styles.suggestionProduct} numberOfLines={1}>
                          {batch.product_name}
                        </Text>
                        <Text style={styles.farmBadge} numberOfLines={1}>
                          {farmNameById.get(batch.farm_id) ??
                            `${t("farm")} #${batch.farm_id}`}
                        </Text>
                      </View>

                      <Text style={styles.batchPriceText} numberOfLines={1}>
                        {t("priceFrom")}{" "}
                        {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
                      </Text>

                      <Text style={styles.suggestionMeta} numberOfLines={1}>
                        {t("available")}:{" "}
                        {Number(batch.remaining_quantity_kg ?? 0).toFixed(2)} kg
                        {batch.harvest_date ? ` • ${batch.harvest_date}` : ""}
                      </Text>
                    </View>
                  </View>
                </Pressable>
              ))}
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
    height: 94,
    borderRadius: 16,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  categoryIcon: {
    fontSize: 23,
  },
  productPillActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  productPillText: {
    fontSize: 11,
    fontWeight: "600",
    color: "#1f2937",
    textAlign: "center",
  },
  productPillTextActive: {
    color: uiTheme.colors.primary,
  },
  suggestionsRow: {
    gap: 12,
    paddingRight: 4,
  },
  suggestionCard: {
    position: "relative",
    width: 170,
    height: 196,
    backgroundColor: "transparent",
    borderRadius: uiTheme.radius.card,
    padding: 10,
    borderWidth: 0,
    elevation: 0,
  },
  suggestionCardContent: {
    flex: 1,
    justifyContent: "space-between",
  },
  favoriteButton: {
    position: "absolute",
    top: 16,
    right: 20,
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
    alignItems: "center",
    justifyContent: "flex-start",
    gap: 8,
    paddingRight: 40,
  },
  farmBadge: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: "700",
    color: "#15803d",
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  farmerAvatarSquare: {
    width: 145,
    height: 145,
    borderRadius: 14,
  },
  farmerAvatarFallback: {
    width: 145,
    height: 145,
    borderRadius: 14,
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
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  batchIconText: {
    fontSize: 22,
    lineHeight: 28,
    textAlign: "center",
    textAlignVertical: "center",
  },
  suggestionBottomBlock: {
    gap: 3,
  },
  suggestionProduct: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  suggestionFarmer: {
    fontSize: 13,
    fontWeight: "500",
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
  batchCard: {
    width: 240,
    height: 112,
    backgroundColor: "transparent",
    borderRadius: uiTheme.radius.card,
    padding: 12,
    justifyContent: "center",
    borderWidth: 0,
    elevation: 0,
  },
  batchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  batchInfoCol: {
    flex: 1,
    gap: 3,
  },
  batchHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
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
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#bbf7d0",
  },
  activateFarmerText: {
    flex: 1,
    gap: 4,
  },
  activateFarmerTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: "#111827",
  },
  activateFarmerDescription: {
    fontSize: 13,
    color: "#6b7280",
  },
});