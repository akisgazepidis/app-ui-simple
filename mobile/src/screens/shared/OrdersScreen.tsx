import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/FixedText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api } from "../../api/client";
import OrderCard from "../../components/OrderCard";
import PickupQrModal from "../../components/PickupQrModal";
import DeliveryScannerModal from "../../components/DeliveryScannerModal";
import RatingModal from "../../components/RatingModal";
import ReportProblemModal from "../../components/ReportProblemModal";
import SalesCapBanner from "../../components/SalesCapBanner";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLanguage } from "../../i18n/LanguageContext";
import type { BuyerOrder, FarmerSale, VerificationInfo } from "../../types";
import { uiTheme } from "../../theme/uiTheme";

interface OrdersScreenProps {
  /**
   * "buyer": the purchases the user made ("My purchases").
   * "farmer": the purchases made from the user's harvests ("Sales").
   */
  perspective: "buyer" | "farmer";
  userId: number;
  /** Farmer: open the verification screen. */
  onOpenVerification?: () => void;
  /** Farmer: the sales just loaded (keeps the tab's counter in step). */
  onSalesLoaded?: (sales: FarmerSale[]) => void;
}

const promptedKey = (userId: number) => `verifyPrompted:${userId}`;

export default function OrdersScreen({ perspective, userId, onOpenVerification, onSalesLoaded }: OrdersScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const isFarmer = perspective === "farmer";

  const [orders, setOrders] = useState<(BuyerOrder | FarmerSale)[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [rateTarget, setRateTarget] = useState<{
    order: BuyerOrder;
    stars: number;
    justDelivered: boolean;
  } | null>(null);
  const [pickupSale, setPickupSale] = useState<FarmerSale | null>(null);
  const [scanningOrder, setScanningOrder] = useState<BuyerOrder | null>(null);
  const [problemOrder, setProblemOrder] = useState<BuyerOrder | null>(null);
  const [verification, setVerification] = useState<VerificationInfo | null>(null);
  /** Farmer with several farms: the farm whose sales are shown (null = all). */
  const [farmFilter, setFarmFilter] = useState<number | null>(null);

  const salesFarms = useMemo(() => {
    if (!isFarmer) return [];
    const farms = new Map<number, string>();
    for (const order of orders) {
      if (!farms.has(order.farm_id)) farms.set(order.farm_id, order.farm_name);
    }
    return [...farms].map(([id, name]) => ({ id, name }));
  }, [isFarmer, orders]);
  const showFarmTabs = salesFarms.length > 1;
  const activeFarm = showFarmTabs && salesFarms.some((farm) => farm.id === farmFilter)
    ? farmFilter
    : null;
  const shownOrders = activeFarm == null
    ? orders
    : orders.filter((order) => order.farm_id === activeFarm);

  /** The report is sent once; if only the photo fails, the buyer sends the photo again. */
  const handleReportProblem = async (order: BuyerOrder, reason: string, photoUri: string) => {
    if (!order.tracking_token) return false;
    let reported = !!order.dispute_reason;
    try {
      if (!reported) {
        await api.reportProblem(order.tracking_token, reason);
        reported = true;
      }
      await api.uploadDisputePhoto(order.tracking_token, photoUri);
      setProblemOrder(null);
      Alert.alert(t("reportProblem"), t("reportProblemSent"));
      void loadOrders(true);
      return true;
    } catch (err: any) {
      if (reported) {
        // The report is in; keep the window open with the same photo for another try.
        setProblemOrder({ ...order, status: "DISPUTED", dispute_reason: reason, has_dispute_photo: false });
        void loadOrders(true);
        Alert.alert(t("error"), `${t("problemPhotoFailed")}${err?.message ? `\n\n${err.message}` : ""}`);
      } else {
        Alert.alert(t("error"), err?.message || t("error"));
      }
      return false;
    }
  };

  // While the farmer shows the QR, watch for the courier's scan.
  const pickupSaleId = pickupSale?.id;
  useEffect(() => {
    if (pickupSaleId == null) return;

    const timer = setInterval(async () => {
      try {
        const sales = await api.getMySales();
        const sale = sales.find((item) => item.id === pickupSaleId);
        if (sale && !sale.pickup_url) {
          setOrders(sales);
          onSalesLoaded?.(sales);
          setPickupSale(null);
          Alert.alert(t("success"), t("courierPickedUp"));
        }
      } catch {
        // Try again on the next tick.
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [pickupSaleId, t, onSalesLoaded]);

  const handleDeliveryScanned = async (code: string) => {
    try {
      const { order_id } = await api.confirmDelivery(code);
      setScanningOrder(null);

      const fresh = await api.getMyOrders();
      setOrders(fresh);
      const delivered = fresh.find((item) => item.id === order_id);

      if (delivered && !delivered.my_rating) {
        // Let the scanner finish closing before the pop-up opens (iOS).
        setTimeout(
          () => setRateTarget({ order: delivered, stars: 0, justDelivered: true }),
          500
        );
      } else {
        Alert.alert(t("success"), t("deliveryCompleted"));
      }
    } catch (err: any) {
      setScanningOrder(null);
      Alert.alert(t("error"), err?.message || t("deliveryConfirmFailed"));
    }
  };

  // Tapping stars on a card opens the pop-up with them picked.
  const handleRate = (order: BuyerOrder, stars: number) => {
    setRateTarget({ order, stars, justDelivered: false });
  };

  const handleSubmitRating = async (order: BuyerOrder, stars: number, comment: string) => {
    try {
      await api.rateOrder(order.id, stars, comment);
      setOrders((current) =>
        current.map((item) =>
          item.id === order.id ? { ...item, my_rating: stars } : item
        )
      );
      setRateTarget(null);
    } catch (err: any) {
      setRateTarget(null);
      Alert.alert(t("error"), err?.message || t("ratingFailed"));
      void loadOrders(true);
    }
  };

  const loadOrders = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        if (isFarmer) {
          const [sales, info] = await Promise.all([
            api.getMySales(),
            api.getVerification().catch(() => null),
          ]);
          setOrders(sales);
          onSalesLoaded?.(sales);
          setVerification(info);
        } else {
          setOrders(await api.getMyOrders());
        }
      } catch (err: any) {
        Alert.alert(
          t("error"),
          err?.message || t(isFarmer ? "salesLoadFailed" : "ordersLoadFailed")
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [isFarmer, t, onSalesLoaded]
  );

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  // Before the first payment (the first completed sale), offer the
  // verification once. "Later" is fine: only the sales cap enforces it.
  const hasCompletedSale = orders.some((order) => order.status === "COMPLETED");
  const unverified = verification?.status === "UNVERIFIED";
  useEffect(() => {
    if (!isFarmer || !hasCompletedSale || !unverified || !onOpenVerification) return;
    let cancelled = false;
    void (async () => {
      if (await AsyncStorage.getItem(promptedKey(userId))) return;
      await AsyncStorage.setItem(promptedKey(userId), "1");
      if (cancelled) return;
      Alert.alert(t("verifyPromptTitle"), t("verifyPromptBody"), [
        { text: t("later"), style: "cancel" },
        { text: t("verifyAccount"), onPress: onOpenVerification },
      ]);
    })();
    return () => {
      cancelled = true;
    };
  }, [isFarmer, hasCompletedSale, unverified, onOpenVerification, userId, t]);

  if (loading) {
    return (
      <View style={[styles.center, { paddingTop: insets.top }]}>
        <ActivityIndicator size="large" color="#15803d" />
      </View>
    );
  }

  return (
    <>
    <FlatList
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: 12,
          paddingBottom: Math.max(insets.bottom, 16) + 24,
        },
      ]}
      data={shownOrders}
      keyExtractor={(order) => String(order.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void loadOrders(true)}
          tintColor="#15803d"
        />
      }
      ListHeaderComponent={
        <View style={styles.headerBlock}>
          <View style={styles.headerCard}>
            <Text style={styles.title}>
              {t(isFarmer ? "salesTitle" : "myOrdersTitle")}
            </Text>
          </View>
          {isFarmer && verification ? (
            <SalesCapBanner info={verification} onVerify={onOpenVerification} />
          ) : null}
          {showFarmTabs ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.tabsRow}
            >
              {[{ id: null as number | null, name: t("allFarms") }, ...salesFarms].map((farm) => {
                const selected = farm.id === activeFarm;
                return (
                  <Pressable
                    key={farm.id ?? "all"}
                    style={[styles.tab, selected && styles.tabActive]}
                    onPress={() => setFarmFilter(farm.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.tabText, selected && styles.tabTextActive]}>
                      {farm.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <View style={styles.emptyCard}>
          <Text style={styles.emptyText}>
            {t(isFarmer ? "noSalesYet" : "noOrdersYet")}
          </Text>
        </View>
      }
      renderItem={({ item }) => (
        <OrderCard
          order={item}
          perspective={perspective}
          onRate={isFarmer ? undefined : handleRate}
          onHandToCourier={isFarmer ? setPickupSale : undefined}
          onScanDelivery={isFarmer ? undefined : setScanningOrder}
          onReportProblem={isFarmer ? undefined : setProblemOrder}
        />
      )}
    />

    <RatingModal
      order={rateTarget?.order ?? null}
      initialStars={rateTarget?.stars ?? 0}
      justDelivered={rateTarget?.justDelivered ?? false}
      onClose={() => setRateTarget(null)}
      onSubmit={handleSubmitRating}
    />
    <PickupQrModal sale={pickupSale} onClose={() => setPickupSale(null)} />
    <ReportProblemModal
      order={problemOrder}
      onClose={() => setProblemOrder(null)}
      onSubmit={handleReportProblem}
    />
    <DeliveryScannerModal
      visible={!!scanningOrder}
      onClose={() => setScanningOrder(null)}
      onScanned={handleDeliveryScanned}
    />
    </>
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
  headerBlock: {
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
  tabsRow: {
    gap: 8,
    alignItems: "center",
  },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.pill,
  },
  tabActive: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  tabText: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  tabTextActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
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
});
