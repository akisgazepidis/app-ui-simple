import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "../../components/FixedText";
import { ProductIcon } from "../../components/ProductIcon";
import PriceBreakdown from "../../components/PriceBreakdown";
import CheckoutModal, { type CheckoutItem } from "../../components/CheckoutModal";
import PurchaseSuccess from "../../components/PurchaseSuccess";
import AsyncStorage from "@react-native-async-storage/async-storage";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { api, type DeliveryArea, type DeliveryDetails } from "../../api/client";
import { useCart, type CartItem } from "../../cart/CartContext";
import { useLanguage } from "../../i18n/LanguageContext";
import { sanitizeDecimalInput } from "../../utils/decimalInput";
import { batchQualityText, harvestLabel } from "../../utils/batchLabels";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import {
  checkPurchaseQuantity,
  describePurchaseQuantityError,
} from "../../utils/purchaseRules";
import { uiTheme } from "../../theme/uiTheme";

interface Props {
  onPurchaseSuccess: () => void;
  onBrowse: () => void;
}

type Parcel = { key: string; farmNames: string[]; region: string | null; items: CartItem[] };
type Quote = { shipping: number; fee: number; minFreight: number | null };

// The last area picked, so the buyer doesn't pick it every time (decision 24/12).
const AREA_KEY = "deliveryAreaId";

/** Lots from the same farm travel together: the seller takes them to the courier of the
 * farm's area as one parcel (decision 24/12). */
function groupIntoParcels(items: CartItem[]): Parcel[] {
  const parcels = new Map<string, Parcel>();
  for (const item of items) {
    const key = `farm-${item.farmId}`;
    const parcel = parcels.get(key) ?? { key, farmNames: [], region: item.farmRegion ?? null, items: [] };
    const farmName = item.farmName ?? "";
    if (farmName && !parcel.farmNames.includes(farmName)) parcel.farmNames.push(farmName);
    parcel.items.push(item);
    parcels.set(key, parcel);
  }
  return [...parcels.values()];
}

const stockOf = (item: CartItem) => ({
  remaining_quantity_kg: item.remainingKg,
});

export default function CartScreen({ onPurchaseSuccess, onBrowse }: Props) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { items, setQuantity, removeItem, clear, refresh } = useCart();

  const [refreshing, setRefreshing] = useState(true);
  const [checkout, setCheckout] = useState<CheckoutItem | null>(null);
  /** Total of the purchase just made: shows the full-screen cart animation. */
  const [doneTotal, setDoneTotal] = useState<number | null>(null);
  // What the user is typing, per lot (the cart keeps the parsed number).
  const [drafts, setDrafts] = useState<Record<number, string>>({});

  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  // Prices and stock may have changed since the lots were added.
  const reload = useCallback(async () => {
    const ids = itemsRef.current.map((item) => item.batchId);
    if (ids.length === 0) {
      setRefreshing(false);
      return;
    }
    const results = await Promise.allSettled(ids.map((id) => api.getBatch(id)));
    refresh(
      results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []))
    );
    setRefreshing(false);
  }, [refresh]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const parcels = useMemo(() => groupIntoParcels(items), [items]);
  const problemFor = (item: CartItem) =>
    !item.available ? "unavailable" : checkPurchaseQuantity(stockOf(item), item.quantityKg);
  const hasProblems = items.some((item) => problemFor(item) !== null);
  const productsTotal = items.reduce((sum, item) => sum + item.quantityKg * item.pricePerKg, 0);

  // Delivery area, picked in the cart; the freight runs from each seller's area to it.
  const [areas, setAreas] = useState<DeliveryArea[]>([]);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [savedAreaId, setSavedAreaId] = useState<number | null | undefined>(undefined);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const linesKey = items.map((item) => `${item.batchId}:${item.quantityKg}`).join(",");

  useEffect(() => {
    AsyncStorage.getItem(AREA_KEY)
      .then((raw) => setSavedAreaId(raw ? Number(raw) : null))
      .catch(() => setSavedAreaId(null));
  }, []);

  useEffect(() => {
    if (savedAreaId === undefined) return;
    let active = true;
    api
      .getDeliveryAreas()
      .then((list) => {
        if (!active) return;
        setAreas(list);
        setAreaId((current) => {
          const wanted = current ?? savedAreaId;
          return list.some((area) => area.id === wanted) ? wanted : null;
        });
      })
      .catch(() => active && setAreas([]));
    return () => {
      active = false;
    };
  }, [savedAreaId]);

  const pickArea = (value: string) => {
    const id = Number(value);
    setAreaId(id);
    AsyncStorage.setItem(AREA_KEY, String(id)).catch(() => {});
  };

  // The same calculation as the purchase, so what the cart shows is what is charged.
  useEffect(() => {
    setQuoteError(null);
    if (areaId == null || !linesKey || hasProblems) {
      setQuote(null);
      setQuoting(false);
      return;
    }
    // The last amount stays on screen while the new one is worked out.
    let active = true;
    setQuoting(true);
    const timer = setTimeout(() => {
      api
        .quotePricing(
          areaId,
          itemsRef.current.map((item) => ({ batch_id: item.batchId, quantity_kg: item.quantityKg }))
        )
        .then((data) => {
          if (!active) return;
          setQuote({
            shipping: Number(data.shipping_amount),
            fee: Number(data.commission_amount),
            minFreight: data.min_freight_amount ? Number(data.min_freight_amount) : null,
          });
        })
        .catch((err) => {
          if (!active) return;
          setQuote(null);
          setQuoteError(err instanceof Error ? err.message : t("error"));
        })
        .finally(() => active && setQuoting(false));
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [areaId, linesKey, hasProblems, t]);

  const handleQuantity = (item: CartItem, text: string) => {
    const clean = sanitizeDecimalInput(text);
    setDrafts((current) => ({ ...current, [item.batchId]: clean }));
    setQuantity(item.batchId, parseFloat(clean) || 0);
  };

  const handleRemove = (item: CartItem) => {
    removeItem(item.batchId);
    setDrafts((current) => {
      const next = { ...current };
      delete next[item.batchId];
      return next;
    });
  };

  const handleCheckout = () => {
    const firstProblem = items.find((item) => problemFor(item) !== null);
    if (firstProblem) {
      const problem = problemFor(firstProblem);
      if (problem && problem !== "unavailable") {
        const { title, message } = describePurchaseQuantityError(problem, t);
        Alert.alert(`${firstProblem.productName}: ${title}`, message);
      } else {
        Alert.alert(t("error"), t("cartFixItems"));
      }
      return;
    }
    const area = areas.find((a) => a.id === areaId);
    if (!area) {
      Alert.alert(t("error"), t("deliveryAreaRequired"));
      return;
    }
    if (quoteError) {
      Alert.alert(t("error"), quoteError);
      return;
    }
    if (!quote) return;
    setCheckout({
      productsTotal,
      areaId: area.id,
      areaName: area.name,
      shippingAmount: quote.shipping,
      commissionAmount: quote.fee,
      minFreight: quote.minFreight,
      lines: items.map((item) => ({
        batchId: item.batchId,
        productName: item.productName,
        variety: item.variety,
        quantityKg: item.quantityKg,
      })),
    });
  };

  const placeOrders = async (delivery: DeliveryDetails) => {
    try {
      const orders = await api.checkoutCart({
        items: items.map((item) => ({ batch_id: item.batchId, quantity_kg: item.quantityKg })),
        delivery,
      });
      const total = orders.reduce((sum, order) => sum + Number(order.total_amount), 0);
      setCheckout(null);
      clear();
      // Let the checkout window finish closing before the next one opens (iOS).
      setTimeout(() => setDoneTotal(total), 350);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("purchaseFailed"));
      // Show what changed (e.g. someone bought the last kilos).
      void reload();
    }
  };

  const purchaseDone = (
    <PurchaseSuccess
      total={doneTotal}
      onFinish={() => {
        setDoneTotal(null);
        onPurchaseSuccess();
      }}
    />
  );

  if (items.length === 0) {
    return (
      <View style={[styles.container, styles.empty]}>
        {purchaseDone}
        <Ionicons name="cart-outline" size={56} color={uiTheme.colors.muted} />
        <Text style={styles.emptyTitle}>{t("cartEmpty")}</Text>
        <Text style={styles.emptyHint}>{t("cartEmptyHint")}</Text>
        <Pressable style={styles.secondaryBtn} onPress={onBrowse} accessibilityRole="button">
          <Text style={styles.secondaryBtnText}>{t("continueShopping")}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content} {...KEYBOARD_SCROLL_PROPS}>
        {refreshing ? (
          <ActivityIndicator color={uiTheme.colors.primary} style={styles.loader} />
        ) : null}

        {parcels.map((parcel) => (
          <View key={parcel.key} style={styles.card}>
            <View style={styles.parcelHeader}>
              <MaterialCommunityIcons name="truck-outline" size={22} color={uiTheme.colors.primary} />
              <View style={styles.flex}>
                <Text style={styles.parcelTitle} numberOfLines={1}>
                  {t("cartParcelFrom")} {parcel.farmNames.join(", ")}
                </Text>
                <Text style={styles.parcelHint}>
                  {parcel.region
                    ? t("cartParcelRegion").replace("{region}", parcel.region)
                    : t("cartParcelHint")}
                </Text>
              </View>
            </View>

            {parcel.items.map((item) => {
              const problem = problemFor(item);
              const problemText =
                problem === "unavailable"
                  ? t("cartUnavailable")
                  : problem
                    ? describePurchaseQuantityError(problem, t).message
                    : null;
              return (
                <View key={item.batchId} style={styles.itemRow}>
                  <ProductIcon name={item.productName} style={styles.itemIcon} />
                  <View style={styles.flex}>
                    <Text style={styles.itemName} numberOfLines={1}>
                      {item.productName}
                      {item.variety ? ` · ${item.variety}` : ""}
                    </Text>
                    <Text style={styles.itemMeta}>
                      {(() => {
                        const category = batchQualityText(
                          { quality_class: item.qualityClass, quality_grade: item.qualityGrade, size_label: item.sizeLabel },
                          t
                        );
                        return category ? `${category} · ` : "";
                      })()}
                      {item.harvestDate ? `${harvestLabel({ harvest_date: item.harvestDate }, t)} · ` : ""}
                      {item.pricePerKg.toFixed(2)} €/kg
                    </Text>
                    <View style={styles.qtyRow}>
                      <TextInput
                        style={[styles.qtyInput, problem && styles.qtyInputError]}
                        value={drafts[item.batchId] ?? String(item.quantityKg)}
                        onChangeText={(text) => handleQuantity(item, text)}
                        keyboardType="decimal-pad"
                        editable={item.available}
                        accessibilityLabel={`${t("quantity")} ${item.productName}`}
                      />
                      <Text style={styles.kg}>kg</Text>
                      <Text style={styles.lineTotal}>
                        {(item.quantityKg * item.pricePerKg).toFixed(2)} €
                      </Text>
                    </View>
                    {problemText ? <Text style={styles.problem}>{problemText}</Text> : null}
                  </View>
                  <Pressable
                    onPress={() => handleRemove(item)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`${t("removeFromCart")}: ${item.productName}`}
                  >
                    <Ionicons name="trash-outline" size={22} color={uiTheme.colors.muted} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ))}

        <View style={styles.areaBox}>
          <Text style={styles.areaTitle}>{t("deliveryArea")}</Text>
          <GreekRegionalUnitDropdown<string>
            value={areaId != null ? String(areaId) : ""}
            onChange={pickArea}
            placeholder={t("chooseDeliveryArea")}
            options={areas.map((area) => String(area.id))}
            labelOf={(id) => areas.find((area) => String(area.id) === id)?.name ?? id}
            searchable={areas.length > 10}
          />
          <Text style={styles.areaHint}>{t("deliveryAreaHint")}</Text>
          {quoteError ? <Text style={styles.problem}>{quoteError}</Text> : null}
        </View>

        <PriceBreakdown
          productsTotal={productsTotal}
          shippingAmount={quote ? quote.shipping : null}
          commissionAmount={quote?.fee ?? 0}
        />
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <Pressable
          style={[
            styles.primaryBtn,
            (hasProblems || refreshing || !quote || quoting) && styles.disabled,
          ]}
          onPress={handleCheckout}
          disabled={refreshing || quoting}
          accessibilityRole="button"
        >
          <Text style={styles.primaryBtnText}>{t("checkoutTitle")}</Text>
        </Pressable>
      </View>

      <CheckoutModal
        item={checkout}
        onClose={() => setCheckout(null)}
        onConfirm={placeOrders}
      />
      {purchaseDone}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    padding: 16,
    gap: 14,
  },
  loader: {
    marginBottom: 4,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  emptyHint: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 14,
    gap: 4,
  },
  parcelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  parcelTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  parcelHint: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  flex: {
    flex: 1,
  },
  itemRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 10,
  },
  itemIcon: {
    fontSize: 38,
  },
  itemName: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  itemMeta: {
    fontSize: 13,
    color: uiTheme.colors.muted,
    marginTop: 1,
  },
  qtyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 8,
  },
  qtyInput: {
    minWidth: 80,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  qtyInputError: {
    borderColor: "#dc2626",
  },
  kg: {
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  lineTotal: {
    marginLeft: "auto",
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  areaBox: {
    gap: 6,
  },
  areaTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  areaHint: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  problem: {
    marginTop: 4,
    fontSize: 13,
    color: "#dc2626",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.background,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.pill,
    paddingVertical: 15,
    alignItems: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  secondaryBtn: {
    marginTop: 8,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: uiTheme.radius.pill,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  secondaryBtnText: {
    color: uiTheme.colors.primary,
    fontSize: 15,
    fontWeight: "700",
  },
});
