import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { api } from "../api/client";
import { useLanguage } from "../i18n/LanguageContext";
import type { HubBatch } from "../types";

/** Weighing and sorting at the collection centre. Shows nothing unless the user works a hub. */
export default function HubPanel() {
  const { t } = useLanguage();
  const [batches, setBatches] = useState<HubBatch[]>([]);
  const [kg, setKg] = useState<Record<number, string>>({});

  const load = useCallback(async () => {
    try {
      setBatches(await api.getHubBatches());
    } catch {
      setBatches([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (batches.length === 0) return null;

  const act = async (batch: HubBatch, close: boolean) => {
    const value = (kg[batch.id] ?? "").replace(",", ".").trim();
    if (!value || Number.isNaN(Number(value))) {
      Alert.alert(t("error"), t("invalidQuantity"));
      return;
    }
    try {
      await (close ? api.hubClose(batch.id, value) : api.hubReceive(batch.id, value));
      setKg((prev) => ({ ...prev, [batch.id]: "" }));
      await load();
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("error"));
    }
  };

  return (
    <View style={styles.panel}>
      <Text style={styles.title}>{t("hubTitle")}</Text>
      {batches.map((b) => {
        const closed = !!b.sorting_closed_at;
        const received = !!b.received_at;
        return (
          <View key={b.id} style={styles.card}>
            <Text style={styles.name}>
              {b.product_name}
              {b.quality_class ? ` · ${b.quality_class}` : ""}
              {b.size_label ? ` · ${b.size_label}` : ""}
            </Text>
            <Text style={styles.meta}>
              {b.farm_name}
              {b.grower_name ? ` (${b.grower_name})` : ""} · {b.harvest_date}
            </Text>
            <Text style={styles.meta}>
              {t("hubDeclared")}: {b.declared_kg} kg · {t("hubReserved")}: {b.reserved_kg} kg
            </Text>
            {received ? (
              <Text style={styles.meta}>{t("hubReceived")}: {b.received_kg} kg</Text>
            ) : null}
            {closed ? (
              <Text style={styles.done}>
                {t("hubSorted")}: {b.sorted_kg} kg · {t("hubForSale")}: {b.remaining_quantity_kg} kg
              </Text>
            ) : (
              <View style={styles.row}>
                <TextInput
                  style={styles.input}
                  keyboardType="decimal-pad"
                  placeholder="kg"
                  value={kg[b.id] ?? ""}
                  onChangeText={(v) => setKg((prev) => ({ ...prev, [b.id]: v }))}
                />
                <Pressable style={styles.btn} onPress={() => void act(b, received)}>
                  <Text style={styles.btnText}>{t(received ? "hubCloseSorting" : "hubWeigh")}</Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { marginBottom: 12 },
  title: { fontSize: 18, fontWeight: "700", color: "#14532d", marginBottom: 8 },
  card: { backgroundColor: "#ffffff", borderRadius: 14, padding: 14, marginBottom: 8, borderWidth: 1, borderColor: "#d1fae5" },
  name: { fontSize: 16, fontWeight: "700", color: "#111827" },
  meta: { fontSize: 13, color: "#4b5563", marginTop: 2 },
  done: { fontSize: 13, color: "#15803d", fontWeight: "600", marginTop: 6 },
  row: { flexDirection: "row", gap: 8, marginTop: 8, alignItems: "center" },
  input: { flex: 1, borderWidth: 1, borderColor: "#d1d5db", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 16 },
  btn: { backgroundColor: "#15803d", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  btnText: { color: "#ffffff", fontWeight: "700" },
});
