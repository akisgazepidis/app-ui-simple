import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { EARTH_CATEGORIES, type EarthCategory } from "../../data/earthProductCategories";
import {
  getCategoryForProduct,
  getProductsByCategory,
} from "../../data/earthProducts";
import { getCategoryEmoji, getProductEmoji } from "../../data/earthProductIcons";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import type { Batch } from "../../types";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { uiTheme } from "../../theme/uiTheme";

const CATEGORY_TRANSLATION_KEYS: Record<EarthCategory, TranslationKey> = {
  "Φρούτα": "categoryFruits",
  "Λαχανικά": "categoryVegetables",
  "Όσπρια": "categoryLegumes",
  "Δημητριακά": "categoryGrains",
  "Ελαιούχα": "categoryOilseeds",
  "Μπαχαρικά": "categorySpices",
  "Φαρμακευτικά": "categoryMedicinal",
  "Μανιτάρια": "categoryMushrooms",
};

function shuffleBatches(items: Batch[]): Batch[] {
  const shuffled = [...items];

  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const randomIndex = Math.floor(Math.random() * (i + 1));
    const current = shuffled[i]!;
    shuffled[i] = shuffled[randomIndex]!;
    shuffled[randomIndex] = current;
  }

  return shuffled;
}

interface CategoryHarvestsScreenProps {
  initialCategory: EarthCategory;
  onBack: () => void;
  onOpenSettings: () => void;
  onSelectBatch: (batchId: number) => void;
}

export default function CategoryHarvestsScreen({
  initialCategory,
  onBack,
  onOpenSettings,
  onSelectBatch,
}: CategoryHarvestsScreenProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState(initialCategory);
  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const loadBatches = async () => {
      try {
        const results = await api.getBatches();

        if (!cancelled) {
          setBatches(
            shuffleBatches(results.filter((batch) => batch.status === "OPEN"))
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

    void loadBatches();

    return () => {
      cancelled = true;
    };
  }, [t]);

  const products = useMemo(() => getProductsByCategory(category), [category]);

  const visibleBatches = useMemo(
    () =>
      batches.filter((batch) => {
        if (getCategoryForProduct(batch.product_name) !== category) {
          return false;
        }

        return (
          !selectedProduct ||
          batch.product_name.trim().toLowerCase() ===
            selectedProduct.trim().toLowerCase()
        );
      }),
    [batches, category, selectedProduct]
  );

  const handleSelectCategory = (nextCategory: EarthCategory) => {
    setCategory(nextCategory);
    setSelectedProduct(null);
  };

  const handleSelectProduct = (product: string) => {
    setSelectedProduct((current) => (current === product ? null : product));
  };

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <Pressable
          style={styles.headerButton}
          onPress={onBack}
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={22} color="#111827" />
        </Pressable>

        <Text style={styles.headerTitle} numberOfLines={1}>
          {t(CATEGORY_TRANSLATION_KEYS[category])}
        </Text>

        <Pressable
          style={styles.headerButton}
          onPress={onOpenSettings}
          accessibilityRole="button"
          accessibilityLabel={t("settings")}
        >
          <Ionicons name="person-outline" size={22} color="#111827" />
        </Pressable>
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
          {EARTH_CATEGORIES.map((item) => {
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
                <Text style={styles.categoryIcon}>{getCategoryEmoji(item)}</Text>
                <Text
                  style={[styles.categoryText, active && styles.activeText]}
                  numberOfLines={2}
                >
                  {t(CATEGORY_TRANSLATION_KEYS[item])}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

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
                <Text style={styles.productIcon}>
                  {getProductEmoji(product)}
                </Text>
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

        <Text style={styles.sectionTitle}>{t("harvests")}</Text>

        {loading ? (
          <ActivityIndicator size="large" color="#15803d" />
        ) : visibleBatches.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyText}>{t("noHarvests")}</Text>
          </View>
        ) : (
          visibleBatches.map((batch) => (
            <Pressable
              key={batch.id}
              style={styles.batchCard}
              onPress={() => onSelectBatch(batch.id)}
            >
              <View style={styles.batchIconBox}>
                <Text style={styles.batchIcon}>
                  {getProductEmoji(batch.product_name)}
                </Text>
              </View>

              <View style={styles.batchInfo}>
                <Text style={styles.batchName} numberOfLines={1}>
                  {batch.product_name}
                  {batch.variety ? ` · ${batch.variety}` : ""}
                </Text>

                <Text style={styles.batchPrice}>
                  {t("priceFrom")}{" "}
                  {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
                </Text>

                <Text style={styles.batchMeta}>
                  {t("available")}:{" "}
                  {Number(batch.remaining_quantity_kg ?? 0).toFixed(2)} kg
                  {batch.harvest_date ? ` · ${batch.harvest_date}` : ""}
                </Text>
              </View>
            </Pressable>
          ))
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
  categoryCard: {
    width: 82,
    height: 108,
    padding: 6,
    borderRadius: uiTheme.radius.card,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  categoryIcon: {
    fontSize: 23,
  },
  categoryText: {
    fontSize: 11,
    fontWeight: "600",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  productCard: {
    width: 82,
    height: 75,
    padding: 6,
    borderRadius: uiTheme.radius.card,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  productIcon: {
    fontSize: 25,
  },
  productText: {
    fontSize: 11,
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
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  batchIcon: {
    fontSize: 25,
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
  batchPrice: {
    color: uiTheme.colors.primary,
    fontSize: 13,
    fontWeight: "700",
  },
  batchMeta: {
    color: uiTheme.colors.muted,
    fontSize: 12,
  },
});