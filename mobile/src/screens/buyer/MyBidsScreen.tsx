import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api/client";
import type { BuyerBid } from "../../types";
import {
  useLanguage,
  type TranslationKey,
} from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";

const statusKeys: Record<BuyerBid["status"], TranslationKey> = {
  PENDING: "bidStatusPending",
  ACCEPTED: "bidStatusAccepted",
  REJECTED: "bidStatusRejected",
  CANCELLED: "bidStatusCancelled",
};

const statusColors: Record<BuyerBid["status"], string> = {
  PENDING: "#b45309",
  ACCEPTED: "#15803d",
  REJECTED: "#dc2626",
  CANCELLED: "#6b7280",
};

export default function MyBidsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const [bids, setBids] = useState<BuyerBid[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  const loadBids = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }

      try {
        setBids(await api.getMyBids());
      } catch (err: any) {
        Alert.alert(t("error"), err?.message || t("bidsLoadingFailed"));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [t]
  );

  useEffect(() => {
    void loadBids();
  }, [loadBids]);

  const cancelBid = (bid: BuyerBid) => {
    Alert.alert(
      t("cancelOfferTitle"),
      t("cancelOfferPrompt"),
      [
        { text: t("no"), style: "cancel" },
        {
          text: t("yesCancel"),
          style: "destructive",
          onPress: async () => {
            setCancellingId(bid.id);
            try {
              await api.cancelBid(bid.id);
              await loadBids(true);
              Alert.alert(t("success"), t("offerCancelled"));
            } catch (err: any) {
              Alert.alert(
                t("error"),
                err?.message || t("cancelOfferFailed")
              );
            } finally {
              setCancellingId(null);
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color="#15803d" />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 16) + 24,
        },
      ]}
      data={bids}
      keyExtractor={(bid) => String(bid.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadBids(true)}
          tintColor="#15803d"
        />
      }
      ListHeaderComponent={
        <View style={styles.headerCard}>
          <Text style={styles.title}>{t("myBidsTitle")}</Text>
        </View>
      }
      ListEmptyComponent={
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t("noBidsYet")}</Text>
        </View>
      }
      renderItem={({ item }) => {
        const total =
          Number(item.quantity_kg) * Number(item.offered_price_per_kg);

        return (
          <View style={styles.bidCard}>
            <View style={styles.topRow}>
              <View style={styles.productInfo}>
                <Text style={styles.productName}>{item.product_name}</Text>
                <Text style={styles.farmName}>{item.farm_name}</Text>
              </View>

              <View
                style={[
                  styles.statusBadge,
                  { backgroundColor: `${statusColors[item.status]}18` },
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    { color: statusColors[item.status] },
                  ]}
                >
                  {t(statusKeys[item.status])}
                </Text>
              </View>
            </View>

            {item.variety ? (
              <Text style={styles.meta}>
                {t("variety")}: {item.variety}
              </Text>
            ) : null}

            <View style={styles.detailsRow}>
              <View>
                <Text style={styles.detailLabel}>{t("quantity")}</Text>
                <Text style={styles.detailValue}>{item.quantity_kg} kg</Text>
              </View>

              <View>
                <Text style={styles.detailLabel}>{t("price")}</Text>
                <Text style={styles.detailValue}>
                  {Number(item.offered_price_per_kg).toFixed(2)} €/kg
                </Text>
              </View>

              <View>
                <Text style={styles.detailLabel}>{t("total")}</Text>
                <Text style={styles.detailValue}>{total.toFixed(2)} €</Text>
              </View>
            </View>

            <Text style={styles.meta}>
              {t("batch")} #{item.batch_id} • {item.remaining_quantity_kg} kg{" "}
              {t("available").toLowerCase()}
            </Text>

            {item.status === "PENDING" ? (
              <Pressable
                style={[
                  styles.cancelButton,
                  cancellingId === item.id && styles.cancelButtonDisabled,
                ]}
                disabled={cancellingId === item.id}
                onPress={() => cancelBid(item)}
              >
                <Text style={styles.cancelButtonText}>
                  {cancellingId === item.id
                    ? t("canceling")
                    : t("cancelOffer")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: uiTheme.colors.background,
  },
  content: {
    paddingHorizontal: 16,
    gap: 12,
  },
  headerCard: {
    backgroundColor: "transparent",
    borderRadius: uiTheme.radius.card,
    paddingVertical: 4,
  },
  title: {
    fontSize: 21,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  emptyCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 20,
  },
  emptyText: {
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  bidCard: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 14,
    gap: 10,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  productInfo: {
    flex: 1,
  },
  productName: {
    fontSize: 17,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  farmName: {
    marginTop: 3,
    color: uiTheme.colors.muted,
  },
  statusBadge: {
    alignSelf: "flex-start",
    borderRadius: uiTheme.radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "700",
  },
  meta: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  detailsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  detailLabel: {
    fontSize: 12,
    color: uiTheme.colors.muted,
  },
  detailValue: {
    marginTop: 3,
    fontSize: 14,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  cancelButton: {
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: uiTheme.radius.control,
    paddingVertical: 10,
    alignItems: "center",
  },
  cancelButtonDisabled: {
    opacity: 0.5,
  },
  cancelButtonText: {
    color: "#dc2626",
    fontWeight: "700",
  },
});