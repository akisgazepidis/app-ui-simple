import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "./FixedText";
import PriceBreakdown from "./PriceBreakdown";
import { api, type DeliveryArea, type DeliveryDetails } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";
import { ProductIcon } from "./ProductIcon";
import type { Pricing } from "../hooks/usePricing";
import { KEYBOARD_SCROLL_PROPS } from "../utils/keyboard";
import { uiTheme } from "../theme/uiTheme";

export interface CheckoutLine {
  batchId: number;
  productName: string;
  variety?: string | null;
  quantityKg: number;
}

/** What is being bought: one lot ("Buy now") or the whole cart (`lines`). */
export interface CheckoutItem {
  productName: string;
  variety?: string | null;
  quantityKg: number;
  productsTotal: number;
  /** Every product of the cart. */
  lines: CheckoutLine[];
  /** Parcels (one per farmer); shipping is charged per parcel. */
  parcels?: number;
}

interface CheckoutModalProps {
  item: CheckoutItem | null;
  pricing: Pricing;
  onClose: () => void;
  /** Places the order; resolve when it is done. */
  onConfirm: (delivery: DeliveryDetails) => Promise<void>;
}

const EMPTY: DeliveryDetails = {
  name: "",
  phone: "",
  address: "",
  city: "",
  postal_code: "",
  notes: "",
};

/** Final step of a purchase: where to deliver, the totals, and "Buy". */
export default function CheckoutModal({
  item,
  pricing,
  onClose,
  onConfirm,
}: CheckoutModalProps) {
  const { t } = useLanguage();
  const [delivery, setDelivery] = useState<DeliveryDetails>(EMPTY);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [areas, setAreas] = useState<DeliveryArea[]>([]);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [areaShipping, setAreaShipping] = useState<number | null>(null);
  const [areaFee, setAreaFee] = useState<number>(0);
  // The server's reason when the cart cannot go to the picked area (e.g. below the minimum).
  const [quoteError, setQuoteError] = useState<string | null>(null);
  // Lowest freight per collection centre (decision 24/12), shown under the price summary.
  const [minFreight, setMinFreight] = useState<number | null>(null);

  useEffect(() => {
    if (!item) return;
    setAreaId(null);
    setAreaShipping(null);
    api.getDeliveryAreas().then(setAreas).catch(() => setAreas([]));
  }, [item]);

  // The server works out the whole cart for the picked area with the purchase's own
  // calculation (freight per collection centre), so the total shown is the total charged.
  useEffect(() => {
    setQuoteError(null);
    if (!item || areaId == null) {
      setAreaShipping(null);
      return;
    }
    let active = true;
    api
      .quotePricing(
        areaId,
        item.lines.map((line) => ({ batch_id: line.batchId, quantity_kg: line.quantityKg }))
      )
      .then((data) => {
        if (!active) return;
        setAreaShipping(Number(data.shipping_amount));
        setAreaFee(Number(data.commission_amount));
        setMinFreight(data.min_freight_amount ? Number(data.min_freight_amount) : null);
      })
      .catch((err) => {
        if (!active) return;
        setAreaShipping(null);
        setQuoteError(err instanceof Error ? err.message : t("error"));
      });
    return () => {
      active = false;
    };
  }, [item, areaId]);

  // Start from the details saved at the last purchase.
  useEffect(() => {
    if (!item) return;
    let active = true;
    setSubmitting(false);
    setLoadingProfile(true);
    api
      .getMe()
      .then((me) => {
        if (!active) return;
        setDelivery({
          name: me.full_name ?? "",
          phone: me.phone ?? "",
          address: me.delivery_address ?? "",
          city: me.delivery_city ?? "",
          postal_code: me.delivery_postal_code ?? "",
          notes: "",
        });
      })
      .catch(() => {})
      .finally(() => active && setLoadingProfile(false));
    return () => {
      active = false;
    };
  }, [item]);

  const set = (field: keyof DeliveryDetails) => (value: string) =>
    setDelivery((current) => ({ ...current, [field]: value }));

  const handleConfirm = async () => {
    const trimmed = Object.fromEntries(
      Object.entries(delivery).map(([key, value]) => [key, (value ?? "").trim()])
    ) as unknown as DeliveryDetails;

    if (
      trimmed.name.length < 2 ||
      trimmed.address.length < 3 ||
      trimmed.city.length < 2 ||
      trimmed.postal_code.length < 3
    ) {
      Alert.alert(t("error"), t("deliveryDetailsRequired"));
      return;
    }
    if (areas.length > 0 && areaId == null) {
      Alert.alert(t("error"), t("deliveryAreaRequired"));
      return;
    }
    if (quoteError) {
      Alert.alert(t("error"), quoteError);
      return;
    }
    if (trimmed.phone.replace(/[^0-9]/g, "").length < 6) {
      Alert.alert(t("error"), t("deliveryPhoneInvalid"));
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({
        ...trimmed,
        notes: trimmed.notes || null,
        delivery_area_id: areaId,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const parcels = item?.parcels ?? 1;
  // With an area the server's quote already covers the whole cart, not a fee per parcel.
  const perArea = areaId != null && areaShipping != null;
  const shownPricing: Pricing = perArea
    ? { shippingAmount: areaShipping, commissionAmount: areaFee }
    : pricing;
  const shownParcels = perArea ? 1 : parcels;
  const total = item
    ? item.productsTotal +
      (shownPricing.shippingAmount + shownPricing.commissionAmount) * shownParcels
    : 0;

  return (
    <Modal
      visible={!!item}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={submitting ? undefined : onClose}
    >
      {item ? (
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.title}>{t("checkoutTitle")}</Text>
            <Pressable onPress={onClose} disabled={submitting} hitSlop={10}>
              <Text style={styles.close}>{t("cancel")}</Text>
            </Pressable>
          </View>

          <ScrollView
            contentContainerStyle={styles.content}
            {...KEYBOARD_SCROLL_PROPS}
          >
            <View style={styles.card}>
              {item.lines.map((line, index) => (
                <View key={index} style={styles.lineRow}>
                  <ProductIcon name={line.productName} style={styles.lineIcon} />
                  <View style={styles.lineText}>
                    <Text style={styles.product}>
                      {line.productName}
                      {line.variety ? ` · ${line.variety}` : ""}
                    </Text>
                    <Text style={styles.muted}>{line.quantityKg} kg</Text>
                  </View>
                </View>
              ))}
              <View style={styles.breakdown}>
                <PriceBreakdown
                  productsTotal={item.productsTotal}
                  pricing={shownPricing}
                  parcels={shownParcels}
                />
                {perArea && minFreight ? (
                  <Text style={styles.muted}>
                    {t("minFreightNote").replace("{amount}", minFreight.toFixed(2))}
                  </Text>
                ) : null}
              </View>
            </View>

            {areas.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>{t("deliveryArea")}</Text>
                <Text style={styles.sectionHint}>{t("deliveryAreaHint")}</Text>
                <View style={styles.areaRow}>
                  {areas.map((area) => (
                    <Pressable
                      key={area.id}
                      onPress={() => setAreaId(area.id)}
                      style={[styles.areaChip, areaId === area.id && styles.areaChipActive]}
                    >
                      <Text
                        style={[styles.areaText, areaId === area.id && styles.areaTextActive]}
                      >
                        {area.name}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {quoteError ? <Text style={styles.quoteError}>{quoteError}</Text> : null}
              </>
            ) : null}

            <Text style={styles.sectionTitle}>{t("deliveryDetailsTitle")}</Text>
            <Text style={styles.sectionHint}>{t("deliveryDetailsHint")}</Text>

            {loadingProfile ? (
              <ActivityIndicator color={uiTheme.colors.primary} style={styles.loader} />
            ) : (
              <View style={styles.card}>
                <Field label={t("deliveryName")} value={delivery.name} onChangeText={set("name")} autoComplete="name" />
                <Field
                  label={t("deliveryPhone")}
                  value={delivery.phone}
                  onChangeText={set("phone")}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                />
                <Field
                  label={t("deliveryAddress")}
                  placeholder={t("deliveryAddressPlaceholder")}
                  value={delivery.address}
                  onChangeText={set("address")}
                  autoComplete="street-address"
                />
                <View style={styles.row}>
                  <View style={styles.flex2}>
                    <Field label={t("deliveryCity")} value={delivery.city} onChangeText={set("city")} />
                  </View>
                  <View style={styles.flex1}>
                    <Field
                      label={t("deliveryPostalCode")}
                      value={delivery.postal_code}
                      onChangeText={set("postal_code")}
                      keyboardType="number-pad"
                      autoComplete="postal-code"
                    />
                  </View>
                </View>
                <Field
                  label={t("deliveryNotes")}
                  placeholder={t("deliveryNotesPlaceholder")}
                  value={delivery.notes ?? ""}
                  onChangeText={set("notes")}
                  multiline
                />
              </View>
            )}

            <Text style={styles.finalNote}>{t("confirmPurchasePrompt")}</Text>
          </ScrollView>

          <View style={styles.footer}>
            <Pressable
              style={[styles.buyBtn, (submitting || loadingProfile) && styles.disabled]}
              onPress={() => void handleConfirm()}
              disabled={submitting || loadingProfile}
              accessibilityRole="button"
            >
              {submitting ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.buyText}>
                  {t("buyNow")} · {total.toFixed(2)} €
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      ) : null}
    </Modal>
  );
}

function Field({
  label,
  ...props
}: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, props.multiline && styles.inputMultiline]}
        placeholderTextColor={uiTheme.colors.muted}
        {...props}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  areaRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  quoteError: { color: "#b91c1c", fontSize: 14, lineHeight: 19, marginTop: -6, marginBottom: 16 },
  areaChip: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  areaChipActive: {
    backgroundColor: uiTheme.colors.primary,
    borderColor: uiTheme.colors.primary,
  },
  areaText: { color: uiTheme.colors.text },
  areaTextActive: { color: "#fff" },
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  close: {
    fontSize: 16,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  card: {
    backgroundColor: uiTheme.colors.surface,
    borderRadius: uiTheme.radius.card,
    padding: 16,
  },
  lineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 4,
  },
  lineIcon: {
    fontSize: 28,
  },
  lineText: {
    flex: 1,
  },
  product: {
    fontSize: 17,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  muted: {
    marginTop: 2,
    color: uiTheme.colors.muted,
  },
  breakdown: {
    marginTop: 12,
  },
  sectionTitle: {
    marginTop: 22,
    fontSize: 17,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  sectionHint: {
    marginTop: 2,
    marginBottom: 10,
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  loader: {
    marginVertical: 24,
  },
  field: {
    marginBottom: 12,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  inputMultiline: {
    minHeight: 70,
    textAlignVertical: "top",
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  flex2: {
    flex: 2,
  },
  flex1: {
    flex: 1,
  },
  finalNote: {
    marginTop: 14,
    fontSize: 13,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
    borderTopWidth: 1,
    borderTopColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.background,
  },
  buyBtn: {
    backgroundColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.pill,
    paddingVertical: 15,
    alignItems: "center",
  },
  disabled: {
    opacity: 0.5,
  },
  buyText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});
