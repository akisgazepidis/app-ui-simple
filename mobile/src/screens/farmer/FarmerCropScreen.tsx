import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import type { Batch, Farm, FarmerProfile } from "../../types";
import { getProductEmoji } from "../../data/earthProductIcons";

interface FarmerCropScreenProps {
  farmerId: number;
  initialFarmId?: number | null;
  onSelectBatch?: (batchId: number) => void;
  onOpenSettings?: () => void;
}

const BATCH_STATUS_KEYS: Record<string, TranslationKey> = {
  OPEN: "batchStatusOpen",
  SOLD_OUT: "batchStatusSoldOut",
  CLOSED: "batchStatusClosed",
};

export default function FarmerCropScreen({
  farmerId,
  onSelectBatch,
  onOpenSettings,
}: FarmerCropScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);

  const loadCrops = useCallback(async () => {
    setLoading(true);

    try {
      const farmerData: FarmerProfile = await api.getFarmerProfile(farmerId);
      setProfile(farmerData);

      const farmIds = new Set(
        (farmerData.farms ?? []).map((farm: Farm) => farm.id)
      );
      const allBatches = await api.getBatches();
      setBatches(allBatches.filter((batch) => farmIds.has(batch.farm_id)));
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("harvestsLoadFailed")
      );
    } finally {
      setLoading(false);
    }
  }, [farmerId, t]);

  useEffect(() => {
    void loadCrops();
  }, [loadCrops]);

  const farmNameById = useMemo(() => {
    const map = new Map<number, string>();

    for (const farm of profile?.farms ?? []) {
      map.set(farm.id, farm.name);
    }

    return map;
  }, [profile]);

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#15803d" />
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 16) + 24,
        },
      ]}
    >
      <View style={styles.topLogoutRow}>
        <View />
        {onOpenSettings ? (
          <Pressable
            style={styles.logoutIconBtn}
            onPress={onOpenSettings}
            accessibilityLabel={t("settings")}
            hitSlop={8}
          >
            <Ionicons name="person-outline" size={20} color="#111827" />
          </Pressable>
        ) : null}
      </View>

      <View style={styles.headerCard}>
        <Text style={styles.title}>{t("crop")}</Text>
      </View>

      {batches.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t("noRegisteredHarvests")}</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {batches.map((batch) => {
            const statusKey = BATCH_STATUS_KEYS[batch.status];

            return (
              <Pressable
                key={batch.id}
                style={styles.batchCard}
                onPress={() => onSelectBatch?.(batch.id)}
              >
                <View style={styles.cardTopRow}>
                  <View style={styles.productIconBox}>
                    <Text style={styles.productIconText}>
                      {getProductEmoji(batch.product_name)}
                    </Text>
                  </View>

                  <View style={styles.cardMainCol}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.productName}>
                        {batch.product_name}
                      </Text>
                      <Text style={styles.statusBadge}>
                        {statusKey ? t(statusKey) : batch.status}
                      </Text>
                    </View>

                    <Text style={styles.farmLabel}>
                      {farmNameById.get(batch.farm_id) ??
                        `${t("farm")} #${batch.farm_id}`}
                      {batch.variety ? ` • ${batch.variety}` : ""}
                    </Text>
                  </View>
                </View>

                <View style={styles.metaRow}>
                  <Text style={styles.metaText}>
                    {t("available")}: {batch.remaining_quantity_kg} /{" "}
                    {batch.total_quantity_kg} kg
                  </Text>
                  <Text style={styles.priceText}>
                    {t("priceFrom")} {batch.starting_price_per_kg} €/kg
                  </Text>
                </View>

                {batch.harvest_date ? (
                  <Text style={styles.dateText}>
                    {t("harvestDatePrefix")} {batch.harvest_date}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f6f7f9",
  },
  content: {
    paddingHorizontal: 16,
    gap: 12,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  topLogoutRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  logoutIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e5e7eb",
    alignItems: "center",
    justifyContent: "center",
  },
  headerCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 16,
    elevation: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
  },
  list: {
    gap: 10,
  },
  batchCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: "#e5e7eb",
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  productIconBox: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: "#dcfce7",
    borderWidth: 1,
    borderColor: "#86efac",
    alignItems: "center",
    justifyContent: "center",
  },
  productIconText: {
    fontSize: 18,
  },
  cardMainCol: {
    flex: 1,
    gap: 2,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  productName: {
    fontSize: 16,
    fontWeight: "700",
    color: "#111827",
  },
  statusBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: "#15803d",
    backgroundColor: "#dcfce7",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  farmLabel: {
    fontSize: 13,
    fontWeight: "500",
    color: "#374151",
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: "#4b5563",
  },
  priceText: {
    fontSize: 13,
    fontWeight: "700",
    color: "#111827",
  },
  dateText: {
    fontSize: 12,
    color: "#6b7280",
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
    color: "#6b7280",
  },
});