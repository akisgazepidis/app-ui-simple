import React, { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../../components/FixedText";
import { useCart } from "../../cart/CartContext";
import { useToast } from "../../components/Toast";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { checkPurchaseQuantity, describePurchaseQuantityError } from "../../utils/purchaseRules";
import { ProductIcon } from "../../components/ProductIcon";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";
import type { Batch } from "../../types";
import { formatDate } from "../../utils/date";
import {
  batchClassText,
  harvestGroups,
  qualityGroups,
  sizeInline,
} from "../../utils/batchLabels";

interface ChooseHarvestScreenProps {
  /** The open categories of one product of one farmer (all its harvests). */
  batches: Batch[];
  /** Start from this category, e.g. the harvest card the buyer tapped. */
  initialBatchId?: number;
  /** After adding to the cart: back to where the buyer came from. */
  onAdded: () => void;
}

const SIZE_NONE = "__none__";
const sizeKey = (batch: Batch) => batch.size_label?.trim() || SIZE_NONE;
const euro = (value: number) => `${value.toFixed(2)} €/kg`;

/** A product of one farmer: the buyer picks harvest, quality and size, types the kilos
 * and adds it to the cart, all on one screen. */
export default function ChooseHarvestScreen({
  batches,
  initialBatchId,
  onAdded,
}: ChooseHarvestScreenProps) {
  const { t } = useLanguage();
  const { addItem } = useCart();
  const showToast = useToast();
  const [quantityKg, setQuantityKg] = useState("");
  const harvests = useMemo(() => harvestGroups(batches), [batches]);
  const initial = batches.find((batch) => batch.id === initialBatchId);

  const [harvestKey, setHarvestKey] = useState<string>(
    initial
      ? harvests.find((h) => h.lots.some((lot) => lot.id === initial.id))?.key ?? ""
      : harvests.length === 1
        ? harvests[0].key
        : ""
  );
  const harvest = harvests.find((h) => h.key === harvestKey) ?? null;
  const qualities = useMemo(() => (harvest ? qualityGroups(harvest.lots) : []), [harvest]);

  const [quality, setQuality] = useState<string>(
    initial ? initial.quality_class ?? initial.quality_grade ?? "" : ""
  );
  const sizes = useMemo(
    () => qualities.find((group) => group.key === quality)?.lots ?? [],
    [qualities, quality]
  );
  const [size, setSize] = useState<string>(initial ? sizeKey(initial) : "");

  // A choice that no longer exists is cleared; a single option is chosen for the buyer.
  useEffect(() => {
    if (qualities.length === 1 && quality !== qualities[0].key) setQuality(qualities[0].key);
    else if (quality && !qualities.some((group) => group.key === quality)) setQuality("");
  }, [qualities, quality]);
  useEffect(() => {
    if (sizes.length === 1 && size !== sizeKey(sizes[0])) setSize(sizeKey(sizes[0]));
    else if (size && !sizes.some((lot) => sizeKey(lot) === size)) setSize("");
  }, [sizes, size]);

  const chosen = sizes.find((lot) => sizeKey(lot) === size) ?? null;
  const first = batches[0];
  const quantity = parseFloat(quantityKg) || 0;

  useEffect(() => setQuantityKg(""), [chosen?.id]);

  const handleAddToCart = () => {
    if (!chosen) return;
    const error = checkPurchaseQuantity(chosen, quantity);
    if (error) {
      const { title, message } = describePurchaseQuantityError(error, t);
      Alert.alert(title, message);
      return;
    }
    const existed = addItem(chosen, quantity);
    showToast(
      existed ? t("updatedInCartTitle") : t("addedToCartTitle"),
      `${chosen.product_name}${chosen.variety ? ` · ${chosen.variety}` : ""} — ${quantity} kg`
    );
    onAdded();
  };

  if (!first) {
    return (
      <View style={styles.empty}>
        <Text style={styles.muted}>{t("noLotsForProduct")}</Text>
      </View>
    );
  }

  const harvestText = (key: string) => {
    const h = harvests.find((item) => item.key === key);
    // The label above already says «Συγκομιδή»: the choice is the date alone.
    return h?.harvestDate ? formatDate(h.harvestDate) : "";
  };
  const qualityText = (key: string) => {
    const group = qualities.find((item) => item.key === key);
    // The price shows once, under the choices, for the chosen size.
    return group ? batchClassText(group.lots[0], t) : "";
  };
  const sizeText = (key: string) => {
    const lot = sizes.find((item) => sizeKey(item) === key);
    if (!lot) return "";
    const label = sizeInline(lot.size_label, t) || t("mixedSizes");
    return `${label} · ${Number(lot.remaining_quantity_kg)} kg`;
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} {...KEYBOARD_SCROLL_PROPS}>
      <View style={styles.hero}>
        <ProductIcon name={first.product_name} style={styles.heroIcon} />
        <Text style={styles.product}>{first.product_name}</Text>
        {first.variety ? <Text style={styles.variety}>{first.variety}</Text> : null}
        {first.farm_name ? <Text style={styles.muted}>{first.farm_name}</Text> : null}
      </View>

      <Text style={styles.label}>{t("chooseHarvestLabel")}</Text>
      <GreekRegionalUnitDropdown<string>
        value={harvestKey}
        onChange={setHarvestKey}
        placeholder={t("chooseHarvestPlaceholder")}
        options={harvests.map((h) => h.key)}
        labelOf={harvestText}
        searchable={false}
      />

      <Text style={styles.label}>{t("quality")}</Text>
      {harvest ? (
        <GreekRegionalUnitDropdown<string>
          value={quality}
          onChange={setQuality}
          placeholder={t("chooseQualityPlaceholder")}
          options={qualities.map((group) => group.key)}
          labelOf={qualityText}
          searchable={false}
        />
      ) : (
        <Text style={styles.muted}>{t("chooseHarvestFirst")}</Text>
      )}

      <Text style={styles.label}>{t("size")}</Text>
      {harvest && quality ? (
        <GreekRegionalUnitDropdown<string>
          value={size}
          onChange={setSize}
          placeholder={t("chooseSizePlaceholder")}
          options={sizes.map(sizeKey)}
          labelOf={sizeText}
          searchable={false}
        />
      ) : (
        <Text style={styles.muted}>{t("chooseQualityFirst")}</Text>
      )}

      {chosen ? (
        <>
          <View style={styles.summary}>
            <Text style={styles.price}>{euro(Number(chosen.starting_price_per_kg))}</Text>
            <Text style={styles.muted}>
              {t("available")}: {Number(chosen.remaining_quantity_kg)} kg
            </Text>
          </View>

          <Text style={styles.label}>{t("quantity")} (kg)</Text>
          <TextInput
            style={styles.input}
            value={quantityKg}
            onChangeText={(text) => setQuantityKg(sanitizeDecimalInput(text))}
            keyboardType="decimal-pad"
            placeholder={`${t("available")}: ${Number(chosen.remaining_quantity_kg)} kg`}
            placeholderTextColor={uiTheme.colors.muted}
          />

          <View style={styles.subtotalRow}>
            <Text style={styles.subtotalLabel}>{t("productsTotal")}</Text>
            <Text style={styles.subtotalValue}>
              {(quantity * Number(chosen.starting_price_per_kg)).toFixed(2)} €
            </Text>
          </View>
          <Text style={styles.muted}>{t("shippingAtCart")}</Text>
        </>
      ) : null}

      <Pressable
        style={[styles.button, !chosen && styles.buttonDisabled]}
        disabled={!chosen}
        onPress={handleAddToCart}
        accessibilityRole="button"
      >
        <Ionicons name="cart-outline" size={19} color="#ffffff" />
        <Text style={styles.buttonText}>{t("addToCart")}</Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: uiTheme.colors.background },
  content: { padding: 20, paddingBottom: 48, gap: 8 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  hero: { alignItems: "center", marginBottom: 16, gap: 2 },
  heroIcon: { fontSize: 130, textAlign: "center" },
  product: { fontSize: 24, fontWeight: "700", color: uiTheme.colors.text, marginTop: 8 },
  variety: { fontSize: 16, color: "#6b7280" },
  label: { fontSize: 15, fontWeight: "700", color: uiTheme.colors.text, marginTop: 12 },
  muted: { fontSize: 14, color: uiTheme.colors.muted },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginTop: 18,
  },
  price: { fontSize: 26, fontWeight: "800", color: uiTheme.colors.primary },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  subtotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 14,
    padding: 14,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  subtotalLabel: { fontSize: 15, color: uiTheme.colors.text },
  subtotalValue: { fontSize: 18, fontWeight: "800", color: uiTheme.colors.text },
  button: {
    marginTop: 20,
    paddingVertical: 15,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: "#ffffff", fontSize: 17, fontWeight: "700" },
});
