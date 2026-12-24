import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text } from "../../components/FixedText";
import { ProductIcon } from "../../components/ProductIcon";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";
import type { Batch } from "../../types";
import {
  batchClassText,
  harvestAge,
  harvestGroups,
  harvestLabel,
  qualityGroups,
  sizeInline,
} from "../../utils/batchLabels";

interface ChooseHarvestScreenProps {
  /** The open categories of one product of one farmer (all its harvests). */
  batches: Batch[];
  /** Start from this category, e.g. the harvest card the buyer tapped. */
  initialBatchId?: number;
  /** All three chosen: on to the purchase of that category. */
  onContinue: (batchId: number) => void;
}

const SIZE_NONE = "__none__";
const sizeKey = (batch: Batch) => batch.size_label?.trim() || SIZE_NONE;
const euro = (value: number) => `${value.toFixed(2)} €/kg`;

/** Between a product and its purchase: the buyer picks harvest, quality and size. */
export default function ChooseHarvestScreen({
  batches,
  initialBatchId,
  onContinue,
}: ChooseHarvestScreenProps) {
  const { t } = useLanguage();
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

  if (!first) {
    return (
      <View style={styles.empty}>
        <Text style={styles.muted}>{t("noLotsForProduct")}</Text>
      </View>
    );
  }

  const harvestText = (key: string) => {
    const h = harvests.find((item) => item.key === key);
    if (!h) return "";
    const age = harvestAge(h.harvestDate, t);
    return `${harvestLabel({ harvest_date: h.harvestDate }, t)}${age ? ` · ${age}` : ""}`;
  };
  const qualityText = (key: string) => {
    const group = qualities.find((item) => item.key === key);
    if (!group) return "";
    const prices = group.lots.map((lot) => Number(lot.starting_price_per_kg));
    const low = Math.min(...prices);
    const from = new Set(prices).size > 1 ? `${t("priceFrom")} ` : "";
    return `${batchClassText(group.lots[0], t)} · ${from}${euro(low)}`;
  };
  const sizeText = (key: string) => {
    const lot = sizes.find((item) => sizeKey(item) === key);
    if (!lot) return "";
    const label = sizeInline(lot.size_label, t) || t("mixedSizes");
    return `${label} · ${euro(Number(lot.starting_price_per_kg))} · ${Number(lot.remaining_quantity_kg)} kg`;
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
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
        <View style={styles.summary}>
          <Text style={styles.price}>{euro(Number(chosen.starting_price_per_kg))}</Text>
          <Text style={styles.muted}>
            {t("available")}: {Number(chosen.remaining_quantity_kg)} kg
          </Text>
        </View>
      ) : null}

      <Pressable
        style={[styles.button, !chosen && styles.buttonDisabled]}
        disabled={!chosen}
        onPress={() => chosen && onContinue(chosen.id)}
        accessibilityRole="button"
      >
        <Text style={styles.buttonText}>{t("continueToPurchase")}</Text>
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
  button: {
    marginTop: 20,
    paddingVertical: 15,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.primary,
    alignItems: "center",
  },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: "#ffffff", fontSize: 17, fontWeight: "700" },
});
