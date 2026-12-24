import React, { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { formatDate } from "../../utils/date";
import { batchClassText, packagingLabel } from "../../utils/batchLabels";
import { Text } from "../../components/FixedText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { useLanguage, type TranslationKey } from "../../i18n/LanguageContext";
import type { Batch, Farm, FarmerProfile } from "../../types";
import { gradeBackground } from "../../components/QualityBadge";
import { ProductIcon } from "../../components/ProductIcon";
import { uiTheme } from "../../theme/uiTheme";

const TAB_GAP = 6;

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
  initialFarmId,
  onEditBatch,
  onOpenSettings,
}: FarmerCropScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const [profile, setProfile] = useState<FarmerProfile | null>(null);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [selectedFarmId, setSelectedFarmId] = useState<number | null>(
    initialFarmId ?? null
  );

  const farms = profile?.farms ?? [];
  const activeFarmId =
    farms.find((farm) => farm.id === selectedFarmId)?.id ?? farms[0]?.id ?? null;

  // One group per product of the chosen farm; the newest harvests first.
  const groups = useMemo(() => {
    const byProduct = new Map<string, Batch[]>();
    for (const batch of batches) {
      if (batch.farm_id !== activeFarmId) continue;
      const list = byProduct.get(batch.product_name) ?? [];
      list.push(batch);
      byProduct.set(batch.product_name, list);
    }
    return [...byProduct.entries()]
      .map(([productName, list]) => ({
        productName,
        batches: [...list].sort(
          (a, b) =>
            (b.harvest_date ?? "").localeCompare(a.harvest_date ?? "") ||
            (b.lot_number ?? 0) - (a.lot_number ?? 0) ||
            b.id - a.id
        ),
        availableKg: Number(
          list
            .reduce((sum, batch) => sum + Number(batch.remaining_quantity_kg), 0)
            .toFixed(2)
        ),
      }))
      .sort((a, b) => a.productName.localeCompare(b.productName, "el"));
  }, [batches, activeFarmId]);

  const [selectedProduct, setSelectedProduct] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  // Five tiles fit across, as in the home screen's categories.
  const tabWidth = Math.min(82, (width - 32 - TAB_GAP * 4) / 5);
  // The chosen product's lots; falls back to the first product.
  const group =
    groups.find((item) => item.productName === selectedProduct) ?? groups[0] ?? null;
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
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.farmTabsRow}
          >
            {farms.map((farm) => {
              const active = farm.id === activeFarmId;
              return (
                <Pressable
                  key={farm.id}
                  style={[styles.farmTab, active && styles.farmTabActive]}
                  onPress={() => setSelectedFarmId(farm.id)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[styles.farmTabText, active && styles.farmTabTextActive]}
                  >
                    {farm.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {groups.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyText}>{t("noHarvestsInFarm")}</Text>
            </View>
          ) : null}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsRow}
          >
            {groups.map((item) => {
              const active = item.productName === group?.productName;
              return (
                <Pressable
                  key={item.productName}
                  style={[styles.tab, { width: tabWidth }, active && styles.tabActive]}
                  onPress={() => setSelectedProduct(item.productName)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <ProductIcon name={item.productName} style={styles.tabEmoji} />
                  <Text
                    style={[styles.tabText, active && styles.tabTextActive]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.75}
                  >
                    {item.productName}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {group ? (
            <View style={styles.group}>
              <Text style={styles.groupMeta}>
                {group.batches.length}{" "}
                {t(group.batches.length === 1 ? "oneLot" : "lotsCount")} •{" "}
                {group.availableKg} kg {t("availableShort")}
              </Text>
              {group.batches.map((batch) => {
                const statusKey = BATCH_STATUS_KEYS[batch.status];
                const isDeleting = deletingBatchId === batch.id;

                return (
                  <View
                    key={batch.id}
                    style={[
                      styles.batchCard,
                      { backgroundColor: gradeBackground(batch.quality_grade) },
                    ]}
                  >
                    <View style={styles.cardTopRow}>
                      <View style={styles.cardMainCol}>
                        <View style={styles.rowBetween}>
                          <Text style={styles.productName}>
                            {batch.lot_number
                              ? `${t("lotLabel")} ${batch.lot_number}`
                              : batch.product_name}
                          </Text>
                          <Text style={styles.statusBadge}>
                            {statusKey ? t(statusKey) : batch.status}
                          </Text>
                        </View>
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

                    {/* Two aligned columns: details left, figures right. */}
                    <View style={styles.infoTable}>
                      {[
                        [
                          batch.variety ? `${t("variety")}: ${batch.variety}` : "",
                          batch.season_label
                            ? `${t("seasonLabel")} ${batch.season_label}`
                            : "",
                        ],
                        [
                          `${t("available")}: ${Number(batch.remaining_quantity_kg)} / ${Number(batch.total_quantity_kg)} kg`,
                          `${Number(batch.starting_price_per_kg).toFixed(2)} €/kg`,
                        ],
                        [
                          batch.harvest_date
                            ? `${t("harvestDatePrefix")} ${formatDate(batch.harvest_date)}`
                            : "",
                          batchClassText(batch, t)
                            ? `${t("quality")}: ${batchClassText(batch, t)}`
                            : "",
                        ],
                        [
                          batch.packaging_type
                            ? `${t("packaging")}: ${packagingLabel(batch.packaging_type, t)}`
                            : "",
                          batch.size_label?.trim() ? `${t("size")}: ${batch.size_label.trim()}` : "",
                        ],
                      ]
                        .filter(([left, right]) => left || right)
                        .map(([left, right], index) => (
                          <View key={index} style={styles.infoRow}>
                            <Text style={styles.infoLabel} numberOfLines={1}>
                              {left}
                            </Text>
                            <Text style={styles.infoValue} numberOfLines={1}>
                              {right}
                            </Text>
                          </View>
                        ))}
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}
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
    gap: 14,
  },
  // Same look as the farm tabs on the farmer's profile.
  farmTabsRow: {
    gap: 8,
    alignItems: "center",
  },
  farmTab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: uiTheme.colors.background,
    borderRadius: uiTheme.radius.pill,
  },
  farmTabActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  farmTabText: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  farmTabTextActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
  // Same look as the category carousel on the home screen.
  tabsRow: {
    gap: TAB_GAP,
    paddingVertical: 2,
  },
  tab: {
    width: 82,
    height: 126,
    borderRadius: 16,
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  tabActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  tabEmoji: {
    fontSize: 42,
  },
  tabText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#1f2937",
    textAlign: "center",
  },
  tabTextActive: {
    color: uiTheme.colors.primary,
  },
  group: {
    gap: 10,
  },
  groupMeta: {
    marginTop: 1,
    fontSize: 13,
    color: uiTheme.colors.muted,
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
  infoTable: {
    gap: 5,
  },
  infoRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  infoLabel: {
    flexShrink: 1,
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  infoValue: {
    flexShrink: 0,
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
    textAlign: "right",
  },
  disabledBtn: {
    opacity: 0.5,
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