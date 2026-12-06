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
import type { IncomingBid } from "../../types";
import {
  useLanguage,
  type TranslationKey,
} from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";

const statusTranslationKeys: Record<
  IncomingBid["status"],
  TranslationKey
> = {
  PENDING: "newOfferStatus",
  ACCEPTED: "bidStatusAccepted",
  REJECTED: "bidStatusRejected",
  CANCELLED: "bidStatusCancelled",
};

const statusColors: Record<IncomingBid["status"], string> = {
  PENDING: "#b45309",
  ACCEPTED: "#15803d",
  REJECTED: "#dc2626",
  CANCELLED: "#6b7280",
};

export default function IncomingBidsScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  const [bids, setBids] = useState<IncomingBid[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<number | null>(null);

  const loadBids = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        setBids(await api.getIncomingBids());
      } catch (err: any) {
        Alert.alert(
          t("error"),
          err?.message || t("incomingBidsLoadFailed")
        );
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

  const processBid = (
    bid: IncomingBid,
    action: "accept" | "reject"
  ) => {
    const isAccepting = action === "accept";

    Alert.alert(
      t(isAccepting ? "acceptOfferTitle" : "rejectOfferTitle"),
      t(isAccepting ? "acceptOfferPrompt" : "rejectOfferPrompt"),
      [
        { text: t("no"), style: "cancel" },
        {
          text: t(isAccepting ? "accept" : "reject"),
          style: isAccepting ? "default" : "destructive",
          onPress: async () => {
            setProcessingId(bid.id);

            try {
              if (isAccepting) {
                await api.acceptBid(bid.id);
              } else {
                await api.rejectBid(bid.id);
              }

              await loadBids(true);
            } catch (err: any) {
              Alert.alert(
                t("error"),
                err?.message || t("bidActionFailed")
              );
            } finally {
              setProcessingId(null);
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
          onRefresh={() => loadBids(true)}
          tintColor="#15803d"
        />
      }
      ListHeaderComponent={
        <View style={styles.headerCard}>
          <Text style={styles.title}>{t("incomingBidsTitle")}</Text>
        </View>
      }
      ListEmptyComponent={
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>{t("noIncomingBids")}</Text>
        </View>
      }
      renderItem={({ item }) => {
        const total =
          Number(item.quantity_kg) *
          Number(item.offered_price_per_kg);

        return (
          <View style={styles.bidCard}>
            <View style={styles.topRow}>
              <View style={styles.productInfo}>
                <Text style={styles.productName}>{item.product_name}</Text>
                <Text style={styles.buyerName}>
                  {item.buyer_business_name || item.buyer_name}
                </Text>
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
                  {t(statusTranslationKeys[item.status])}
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
              {item.farm_name} • {t("batch")} #{item.batch_id}
            </Text>

            {item.status === "PENDING" ? (
              <View style={styles.actions}>
                <Pressable
                  style={styles.rejectButton}
                  disabled={processingId === item.id}
                  onPress={() => processBid(item, "reject")}
                >
                  <Text style={styles.rejectButtonText}>{t("reject")}</Text>
                </Pressable>

                <Pressable
                  style={styles.acceptButton}
                  disabled={processingId === item.id}
                  onPress={() => processBid(item, "accept")}
                >
                  <Text style={styles.acceptButtonText}>{t("accept")}</Text>
                </Pressable>
              </View>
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
    justifyContent: "center",
    alignItems: "center",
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
  buyerName: {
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
  actions: {
    flexDirection: "row",
    gap: 10,
  },
  rejectButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#dc2626",
    borderRadius: uiTheme.radius.control,
    paddingVertical: 10,
    alignItems: "center",
  },
  rejectButtonText: {
    color: "#dc2626",
    fontWeight: "700",
  },
  acceptButton: {
    flex: 1,
    backgroundColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.control,
    paddingVertical: 10,
    alignItems: "center",
  },
  acceptButtonText: {
    color: uiTheme.colors.surface,
    fontWeight: "700",
  },
});