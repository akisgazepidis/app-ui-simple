import { buyableKg } from "../../utils/purchaseRules";
import React, { useEffect, useState } from "react";
import { placeLabel } from "../../data/greeceMunicipalities";
import CertificationBadges from "../../components/CertificationBadges";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { Ionicons } from "@expo/vector-icons";
import { useCart } from "../../cart/CartContext";
import { useToast } from "../../components/Toast";
import { lotLabel } from "../../utils/batchLabels";
import type { Batch, CatalogSearchItem } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";
import {
  checkPurchaseQuantity,
  defaultPurchaseQuantity,
  describePurchaseQuantityError,
  isLeftoverBatch,
} from "../../utils/purchaseRules";

interface ProductDetailScreenProps {
  item: CatalogSearchItem;
  onViewFarmerProfile: (farmerId: number, farmId: number) => void;
  /** After adding to the cart: back to where the buyer came from. */
  onAdded: () => void;
}

export default function ProductDetailScreen({
  item,
  onViewFarmerProfile,
  onAdded,
}: ProductDetailScreenProps) {
  const { t } = useLanguage();
  const { addItem } = useCart();
  const showToast = useToast();

  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedBatchId, setSelectedBatchId] = useState<number | null>(null);
  const [loadingBatches, setLoadingBatches] = useState(true);

  const [quantityKg, setQuantityKg] = useState("");

  useEffect(() => {
    const loadProductBatches = async () => {
      try {
        const allBatches = await api.getBatches({ q: item.product_name });
        const matching = allBatches.filter(
          (batch) =>
            batch.farm_id === item.farm_id &&
            batch.product_name.toLowerCase() ===
              item.product_name.toLowerCase() &&
            batch.status === "OPEN"
        );

        setBatches(matching);

        if (matching.length > 0) {
          setSelectedBatchId(matching[0].id);
          setQuantityKg(String(defaultPurchaseQuantity(matching[0])));
        }
      } catch {
        setBatches([]);
      } finally {
        setLoadingBatches(false);
      }
    };

    void loadProductBatches();
  }, [item]);

  const selectedBatch =
    batches.find((batch) => batch.id === selectedBatchId) ?? null;

  const handleSelectBatch = (batch: Batch) => {
    setSelectedBatchId(batch.id);
    setQuantityKg(String(defaultPurchaseQuantity(batch)));
  };

  const handleAddToCart = () => {
    if (!selectedBatch) {
      Alert.alert(t("noActiveBatchTitle"), t("noActiveBatchMessage"));
      return;
    }

    const quantity = parseFloat(quantityKg);

    const quantityError = checkPurchaseQuantity(selectedBatch, quantity);
    if (quantityError) {
      const { title, message } = describePurchaseQuantityError(quantityError, t);
      Alert.alert(title, message);
      return;
    }

    const existed = addItem(selectedBatch, quantity);
    showToast(
      existed ? t("updatedInCartTitle") : t("addedToCartTitle"),
      `${item.product_name}${selectedBatch.variety ? ` · ${selectedBatch.variety}` : ""} — ${quantity} kg`
    );
    onAdded();
  };

  const totalCost =
    (parseFloat(quantityKg) || 0) *
    (selectedBatch?.starting_price_per_kg ?? 0);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} {...KEYBOARD_SCROLL_PROPS}>
        <View style={styles.card}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>{item.product_name}</Text>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{item.farm_name}</Text>
            </View>
          </View>

          <CertificationBadges codes={item.product_certifications} />

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("farmer")}:</Text>
            <Text style={styles.value}>{item.farmer_name}</Text>
          </View>

          <View style={styles.infoRow}>
            <Text style={styles.label}>{t("region")}:</Text>
            <Text style={styles.value}>{placeLabel(item.region, item.municipality)}</Text>
          </View>

          {item.altitude_m !== null && item.altitude_m !== undefined ? (
            <View style={styles.infoRow}>
              <Text style={styles.label}>{t("altitude")}:</Text>
              <Text style={styles.value}>{item.altitude_m} m</Text>
            </View>
          ) : null}

          <Pressable
            style={styles.secondaryBtn}
            onPress={() => onViewFarmerProfile(item.farmer_id, item.farm_id)}
          >
            <Text style={styles.secondaryBtnText}>
              {t("viewFarmAndFarmer")}
            </Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("availableBatches")}</Text>

          {loadingBatches ? (
            <ActivityIndicator color="#15803d" />
          ) : batches.length === 0 ? (
            <Text style={styles.emptyText}>{t("noOpenBatches")}</Text>
          ) : (
            batches.map((batch) => {
              const active = batch.id === selectedBatchId;

              return (
                <Pressable
                  key={batch.id}
                  style={[
                    styles.batchOption,
                    active && styles.batchOptionActive,
                  ]}
                  onPress={() => handleSelectBatch(batch)}
                >
                  <View style={styles.batchTop}>
                    <Text style={styles.batchTitle}>
                      {lotLabel(batch, t) || `${t("batch")} #${batch.id}`}
                      {batch.variety ? ` • ${batch.variety}` : ""}
                    </Text>
                    <Text style={styles.batchPrice}>
                      {Number(batch.starting_price_per_kg ?? 0).toFixed(2)} €/kg
                    </Text>
                  </View>

                  <Text style={styles.batchMeta}>
                    {t("available")}: {buyableKg(batch)} kg •{" "}
                    {isLeftoverBatch(batch)
                      ? t("leftoverWholeOnly")
                      : `${t("minOrder")}: ${Number(batch.min_order_kg)} kg`}
                  </Text>
                </Pressable>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{t("addToCart")}</Text>

          <Text style={styles.inputLabel}>{t("quantityOrder")}</Text>
          <TextInput
            style={styles.input}
            value={quantityKg}
            onChangeText={(text) => setQuantityKg(sanitizeDecimalInput(text))}
            keyboardType="decimal-pad"
            placeholder={
              selectedBatch
                ? `${t("minimum")} ${defaultPurchaseQuantity(selectedBatch)} kg`
                : t("exampleQuantity")
            }
          />

          <Text style={styles.inputLabel}>{t("farmerPrice")}</Text>
          <Text style={styles.value}>
            {selectedBatch
              ? `${Number(selectedBatch.starting_price_per_kg).toFixed(2)} €/kg`
              : t("selectBatch")}
          </Text>

          <View style={styles.subtotalRow}>
            <Text style={styles.subtotalLabel}>{t("productsTotal")}</Text>
            <Text style={styles.subtotalValue}>{totalCost.toFixed(2)} €</Text>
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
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
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
    gap: 10,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
    flex: 1,
  },
  badge: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: uiTheme.radius.pill,
  },
  badgeText: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
    fontSize: 12,
  },
  sectionTitle: {
    fontSize: 17,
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
  secondaryBtn: {
    marginTop: 6,
    paddingVertical: 10,
    borderRadius: uiTheme.radius.control,
    borderWidth: 1,
    borderColor: uiTheme.colors.primary,
    alignItems: "center",
  },
  secondaryBtnText: {
    color: uiTheme.colors.primary,
    fontWeight: "600",
    fontSize: 14,
  },
  emptyText: {
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  batchOption: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    padding: 12,
    gap: 4,
  },
  batchOptionActive: {
    borderColor: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  batchTop: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  batchTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  batchPrice: {
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  batchMeta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
    marginTop: 2,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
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
    marginTop: 6,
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