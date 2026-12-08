import React, { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { formatDate } from "../../utils/date";
import { Text } from "../../components/FixedText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import type { Batch, Farm, FarmerProfile } from "../../types";
import { getProductEmoji } from "../../data/earthProductIcons";
import { uiTheme } from "../../theme/uiTheme";

interface FarmerCropScreenProps {
  farmerId: number;
  initialFarmId?: number | null;
  onSelectBatch?: (batchId: number) => void;
  onEditBatch?: (batch: Batch) => void;
  onOpenSettings?: () => void;
}

const BATCH_STATUS_KEYS: Record<string, TranslationKey> = {
  OPEN: "batchStatusOpen",
  SOLD_OUT: "batchStatusSoldOut",
  CLOSED: "batchStatusClosed",
};

export default function FarmerCropScreen({
  farmerId,
  onEditBatch,
  onOpenSettings,
}: FarmerCropScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [loading, setLoading] = useState(true);
  const [editBatchesMode, setEditBatchesMode] = useState(false);
  const [deletingBatchId, setDeletingBatchId] = useState<number | null>(null);

  const loadCrops = useCallback(async (showSpinner = true) => {
    if (showSpinner) setLoading(true);

    try {
      const farmerData: FarmerProfile = await api.getFarmerProfile(farmerId);
      setProfile(farmerData);

      const farmIds = new Set(
        (farmerData.farms ?? []).map((farm: Farm) => farm.id)
      );
      const allBatches = await api.getBatches();
      setBatches(allBatches.filter((batch) => farmIds.has(batch.farm_id)));
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("harvestsLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, [farmerId, t]);

  // Reload whenever the screen regains focus (e.g. after editing a harvest).
  const hasLoadedOnce = React.useRef(false);
  useFocusEffect(
    useCallback(() => {
      void loadCrops(!hasLoadedOnce.current);
      hasLoadedOnce.current = true;
    }, [loadCrops])
  );

  const handleDeleteBatch = (batch: Batch) => {
    Alert.alert(
      t("deleteBatchTitle"),
      `${t("deleteBatchPrompt")} "${batch.product_name}"?`,
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("deleteAction"),
          style: "destructive",
          onPress: async () => {
            setDeletingBatchId(batch.id);

            try {
              await api.deleteBatch(batch.id);
              await loadCrops();
            } catch (err: any) {
              Alert.alert(
                t("error"),
                err?.message || t("deleteBatchFailed")
              );
            } finally {
              setDeletingBatchId(null);
            }
          },
        },
      ]
    );
  };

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

      {onOpenSettings ? (
        <View style={styles.topLogoutRow}>
          <View style={styles.headerButtonSpacer} />

          <Pressable
            style={styles.logoutIconBtn}
            onPress={onOpenSettings}
            accessibilityRole="button"
            accessibilityLabel={t("settings")}
            hitSlop={8}
          >
            <Ionicons name="person-outline" size={20} color="#111827" />
          </Pressable>
        </View>
      ) : null}

      <View style={styles.headerCard}>
        <View style={styles.headerCardRow}>
          <Text style={styles.title}>{t("crop")}</Text>

          {batches.length > 0 ? (
            <Pressable
              style={[
                styles.logoutIconBtn,
                editBatchesMode && styles.editBatchesBtnActive,
              ]}
              onPress={() => setEditBatchesMode((previous) => !previous)}
              accessibilityRole="button"
              accessibilityLabel={t(
                editBatchesMode ? "finishEditingHarvests" : "editHarvests"
              )}
            >
              <Ionicons
                name={editBatchesMode ? "close" : "menu-outline"}
                size={20}
                color={editBatchesMode ? "#ffffff" : "#111827"}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {batches.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t("noRegisteredHarvests")}</Text>
        </View>
      ) : (
        <View style={styles.list}>
          {batches.map((batch) => {
            const statusKey = BATCH_STATUS_KEYS[batch.status];
            const isDeleting = deletingBatchId === batch.id;

            return (
              <View key={batch.id} style={styles.batchCard}>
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

                  {editBatchesMode && onEditBatch ? (
                    <Pressable
                      style={[
                        styles.editBatchBtn,
                        deletingBatchId !== null && styles.disabledBtn,
                      ]}
                      disabled={deletingBatchId !== null}
                      onPress={() => onEditBatch(batch)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t("editHarvestTitle")}: ${
                        batch.product_name
                      }`}
                    >
                      <Ionicons
                        name="create-outline"
                        size={27}
                        color={uiTheme.colors.primary}
                      />
                    </Pressable>
                  ) : null}

                  {editBatchesMode ? (
                    <Pressable
                      style={[
                        styles.deleteBatchBtn,
                        isDeleting && styles.disabledBtn,
                      ]}
                      disabled={deletingBatchId !== null}
                      onPress={() => handleDeleteBatch(batch)}
                      accessibilityRole="button"
                      accessibilityLabel={`${t(
                        "deleteHarvestAccessibilityPrefix"
                      )} ${batch.product_name}`}
                    >
                      {isDeleting ? (
                        <ActivityIndicator size="small" color="#dc2626" />
                      ) : (
                        <Ionicons
                          name="trash-outline"
                          size={27}
                          color="#dc2626"
                        />
                      )}
                    </Pressable>
                  ) : null}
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
                    {t("harvestDatePrefix")} {formatDate(batch.harvest_date)}
                  </Text>
                ) : null}
              </View>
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
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    paddingHorizontal: 16,
    gap: 12,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: uiTheme.colors.background,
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
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  editBatchesBtnActive: {
    backgroundColor: uiTheme.colors.primary,
  },
  headerButtonSpacer: {
    width: 36,
    height: 36,
  },
  headerCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
  },
  headerCardRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  list: {
    gap: 10,
  },
  batchCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 14,
    gap: 8,
  },
  cardTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  productIconBox: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  productIconText: {
    fontSize: 36,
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
    color: uiTheme.colors.text,
  },
  statusBadge: {
    fontSize: 11,
    fontWeight: "700",
    color: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: uiTheme.radius.pill,
  },
  farmLabel: {
    fontSize: 13,
    fontWeight: "500",
    color: uiTheme.colors.muted,
  },
  editBatchBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 6,
  },
  deleteBatchBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#fee2e2",
    alignItems: "center",
    justifyContent: "center",
  },
  disabledBtn: {
    opacity: 0.5,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 2,
  },
  metaText: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  priceText: {
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  dateText: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  emptyCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 20,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
    color: uiTheme.colors.muted,
  },
  screenHeader: {
    gap: 4,
  },
});