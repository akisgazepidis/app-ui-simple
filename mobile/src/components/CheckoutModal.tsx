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
import { api, type DeliveryDetails } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";
import { ProductIcon } from "./ProductIcon";
import { KEYBOARD_SCROLL_PROPS } from "../utils/keyboard";
import { uiTheme } from "../theme/uiTheme";

export interface CheckoutLine {
  batchId: number;
  productName: string;
  variety?: string | null;
  quantityKg: number;
}

/** The cart being bought, with the area and freight already picked in the cart. */
export interface CheckoutItem {
  productsTotal: number;
  lines: CheckoutLine[];
  areaId: number;
  areaName: string;
  shippingAmount: number;
  commissionAmount: number;
  /** Lowest freight per collection centre, shown under the totals. */
  minFreight: number | null;
}

interface CheckoutModalProps {
  item: CheckoutItem | null;
  onClose: () => void;
  /** Places the order; resolve when it is done. */
  onConfirm: (delivery: DeliveryDetails) => Promise<void>;
}

type Form = { name: string; phone: string; address: string };
const EMPTY: Form = { name: "", phone: "", address: "" };

/** Final step of a purchase (decision 24/12): only name, address and phone. */
export default function CheckoutModal({ item, onClose, onConfirm }: CheckoutModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState<Form>(EMPTY);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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
        setForm({
          name: me.full_name ?? "",
          phone: me.phone ?? "",
          address: me.delivery_address ?? "",
        });
      })
      .catch(() => {})
      .finally(() => active && setLoadingProfile(false));
    return () => {
      active = false;
    };
  }, [item]);

  const set = (field: keyof Form) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const handleConfirm = async () => {
    if (!item) return;
    const name = form.name.trim();
    const phone = form.phone.trim();
    const address = form.address.trim();
    if (name.length < 2 || address.length < 3) {
      Alert.alert(t("error"), t("deliveryDetailsRequired"));
      return;
    }
    if (phone.replace(/[^0-9]/g, "").length < 6) {
      Alert.alert(t("error"), t("deliveryPhoneInvalid"));
      return;
    }

    setSubmitting(true);
    try {
      await onConfirm({ name, phone, address, delivery_area_id: item.areaId });
    } finally {
      setSubmitting(false);
    }
  };

  const total = item ? item.productsTotal + item.shippingAmount + item.commissionAmount : 0;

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

          <ScrollView contentContainerStyle={styles.content} {...KEYBOARD_SCROLL_PROPS}>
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
              <Text style={styles.areaLine}>
                {t("deliveryArea")}: <Text style={styles.areaName}>{item.areaName}</Text>
              </Text>
              <View style={styles.breakdown}>
                <PriceBreakdown
                  productsTotal={item.productsTotal}
                  shippingAmount={item.shippingAmount}
                  commissionAmount={item.commissionAmount}
                />
                {item.minFreight ? (
                  <Text style={styles.muted}>
                    {t("minFreightNote").replace("{amount}", item.minFreight.toFixed(2))}
                  </Text>
                ) : null}
              </View>
            </View>

            <Text style={styles.sectionTitle}>{t("deliveryDetailsTitle")}</Text>
            <Text style={styles.sectionHint}>{t("deliveryDetailsHint")}</Text>

            {loadingProfile ? (
              <ActivityIndicator color={uiTheme.colors.primary} style={styles.loader} />
            ) : (
              <View style={styles.card}>
                <Field label={t("deliveryName")} value={form.name} onChangeText={set("name")} autoComplete="name" />
                <Field
                  label={t("deliveryAddress")}
                  placeholder={t("deliveryAddressPlaceholder")}
                  value={form.address}
                  onChangeText={set("address")}
                  autoComplete="street-address"
                />
                <Field
                  label={t("deliveryPhone")}
                  value={form.phone}
                  onChangeText={set("phone")}
                  keyboardType="phone-pad"
                  autoComplete="tel"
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
      <TextInput style={styles.input} placeholderTextColor={uiTheme.colors.muted} {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  areaLine: {
    marginTop: 10,
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  areaName: {
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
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
