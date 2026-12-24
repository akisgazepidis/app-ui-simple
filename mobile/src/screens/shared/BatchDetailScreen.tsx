import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { batchQualityText, lotCategories, packagingLabel } from "../../utils/batchLabels";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { ProductIcon } from "../../components/ProductIcon";
import { formatDate } from "../../utils/date";
import { Ionicons } from "@expo/vector-icons";
import { useCart } from "../../cart/CartContext";
import { useToast } from "../../components/Toast";
import type { Batch } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";
import {
  checkPurchaseQuantity,
  defaultPurchaseQuantity,
  describePurchaseQuantityError,
  isLeftoverBatch,
} from "../../utils/purchaseRules";

interface BatchDetailScreenProps {
  batchId: number;
  /** After adding to the cart: back to where the buyer came from. */
  onAdded: () => void;
}

export default function BatchDetailScreen({
  batchId,
  onAdded,
}: BatchDetailScreenProps) {
  const { t } = useLanguage();
  const { addItem } = useCart();
  const showToast = useToast();

  const [batch, setBatch] = useState<Batch | null>(null);
  const [loading, setLoading] = useState(true);
  const [quantityKg, setQuantityKg] = useState("");
  // The other categories of the same harvest, so the buyer can switch before buying.
  const [categories, setCategories] = useState<Batch[]>([]);

  const chooseCategory = (category: Batch) => {
    setBatch(category);
    setQuantityKg(String(defaultPurchaseQuantity(category)));
  };

  useEffect(() => {
    const loadBatch = async () => {
      try {
        const data = await api.getBatch(batchId);
        setBatch(data);
        setQuantityKg(String(defaultPurchaseQuantity(data)));
        if (data.harvest_id) {
          const harvest = await api.getHarvest(data.harvest_id).catch(() => null);
          const open = (harvest?.categories ?? []).filter(
            (c) => c.id === data.id || (c.status === "OPEN" && Number(c.remaining_quantity_kg) > 0)
          );
          setCategories(lotCategories(open).flatMap((group) => group.lots));
        }
      } catch (err: any) {
        Alert.alert(t("error"), err?.message || t("batchLoadFailed"));
      } finally {
        setLoading(false);
      }
    };

    void loadBatch();
  }, [batchId, t]);

  /** The typed quantity, or null (after explaining why) if it can't be bought. */
  const validQuantity = (): number | null => {
    if (!batch) return null;
    const quantity = parseFloat(quantityKg);
    const quantityError = checkPurchaseQuantity(batch, quantity);
    if (quantityError) {
      const { title, message } = describePurchaseQuantityError(quantityError, t);
      Alert.alert(title, message);
      return null;
    }
    return quantity;
  };

  const handleAddToCart = () => {
    const quantity = validQuantity();
    if (!batch || quantity === null) return;
    const existed = addItem(batch, quantity);
    showToast(
      existed ? t("updatedInCartTitle") : t("addedToCartTitle"),
      `${batch.product_name}${batch.variety ? ` · ${batch.variety}` : ""} — ${quantity} kg`
    );
    onAdded();
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#15803d" />
      </View>
    );
  }

  if (!batch) {
    return (
      <View style={styles.center}>
        <Text>{t("batchNotFound")}</Text>
      </View>
    );
  }

  const totalAmount =
    (parseFloat(quantityKg) || 0) * batch.starting_price_per_kg;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} {...KEYBOARD_SCROLL_PROPS}>
        <View style={styles.card}>
          <View style={styles.productHeader}>
            <ProductIcon name={batch.product_name} style={styles.productIcon} />
            <View style={styles.productHeaderText}>
              <Text style={styles.title}>{batch.product_name}</Text>
              {batch.variety ? (
                <Text style={styles.subtitle}>
                  {t("variety")}: {batch.variety}
                </Text>
              ) : null}
            </View>
          </View>

          {categories.length > 1 ? (
            <>
              <Text style={styles.inputLabel}>{t("chooseCategory")}</Text>
              <View style={styles.categoryRow}>
                {categories.map((category) => {
                  const active = category.id === batch.id;
                  return (
                    <Pressable
                      key={category.id}
                      style={[styles.categoryPill, active && styles.categoryPillActive]}
                      onPress={() => chooseCategory(category)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text style={[styles.categoryName, active && styles.categoryTextActive]} numberOfLines={1}>
                        {batchQualityText(category, t)}
                      </Text>
                      <Text style={[styles.categoryMeta, active && styles.categoryTextActive]}>
                        {Number(category.starting_price_per_kg).toFixed(2)} €/kg · {Number(category.remaining_quantity_kg)} kg
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          <View style={styles.priceRow}>
            <Text style={styles.price}>
              {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
            </Text>
            <Text style={styles.subtitle}>
              {t("available")}: {batch.remaining_quantity_kg} kg
            </Text>
          </View>

          <Text style={styles.inputLabel}>{t("quantity")} (kg)</Text>
          <TextInput
            style={styles.input}
            value={quantityKg}
            onChangeText={(text) => setQuantityKg(sanitizeDecimalInput(text))}
            keyboardType="decimal-pad"
            placeholder={`${t("minimum")} ${defaultPurchaseQuantity(batch)} kg`}
          />

          <View style={styles.subtotalRow}>
            <Text style={styles.subtotalLabel}>{t("productsTotal")}</Text>
            <Text style={styles.subtotalValue}>{totalAmount.toFixed(2)} €</Text>
          </View>
          <Text style={styles.shippingHint}>{t("shippingAtCart")}</Text>

          <Pressable
            style={styles.primaryBtn}
            onPress={handleAddToCart}
            accessibilityRole="button"
          >
            <Ionicons name="cart-outline" size={19} color="#ffffff" />
            <Text style={styles.primaryBtnText}>{t("addToCart")}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("batchDetailsSection")}</Text>

          {batch.lot_number ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("lotLabel")}:</Text>
              <Text style={styles.value}>{batch.lot_number}</Text>
            </View>
          ) : null}

          {batch.season_label ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("seasonLabel")}:</Text>
              <Text style={styles.value}>{batch.season_label}</Text>
            </View>
          ) : null}

          {batch.harvest_date ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("harvestDateLabel")}:</Text>
              <Text style={styles.value}>{formatDate(batch.harvest_date)}</Text>
            </View>
          ) : null}

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("farmerPrice")}:</Text>
            <Text style={styles.value}>
              {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
            </Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("available")}:</Text>
            <Text style={styles.value}>{batch.remaining_quantity_kg} kg</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("minOrder")}:</Text>
            <Text style={styles.value}>
              {isLeftoverBatch(batch)
                ? t("leftoverWholeOnly")
                : `${Number(batch.min_order_kg)} kg`}
            </Text>
          </View>

          {batch.quality_grade ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("quality")}:</Text>
              <Text style={styles.value}>
                {batchQualityText(batch, t)}
              </Text>
            </View>
          ) : null}

          {batch.packaging_type ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("packaging")}:</Text>
              <Text style={styles.value}>
                {packagingLabel(batch.packaging_type, t)}
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  categoryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  categoryPill: {
    flexGrow: 1,
    flexBasis: "45%",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surface,
    paddingVertical: 8,
    paddingHorizontal: 10,
    gap: 2,
  },
  categoryPillActive: {
    borderColor: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  categoryName: {
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  categoryMeta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  categoryTextActive: {
    color: uiTheme.colors.primary,
  },
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
    gap: 16,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: uiTheme.colors.background,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
    gap: 10,
  },
  productHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  productIcon: {
    fontSize: 46,
  },
  productHeaderText: {
    flex: 1,
    gap: 2,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  price: {
    fontSize: 22,
    fontWeight: "800",
    color: uiTheme.colors.primary,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  label: {
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  value: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.text,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  primaryBtn: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 8,
  },
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 6,
    padding: 12,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  subtotalLabel: {
    fontSize: 15,
    color: uiTheme.colors.text,
  },
  subtotalValue: {
    fontSize: 17,
    fontWeight: "800",
    color: uiTheme.colors.text,
  },
  shippingHint: {
    fontSize: 12,
    color: uiTheme.colors.muted,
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