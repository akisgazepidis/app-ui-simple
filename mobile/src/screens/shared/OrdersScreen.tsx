import HubPanel from "../../components/HubPanel";
import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  RefreshControl,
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
}

const promptedKey = (userId: number) => `verifyPrompted:${userId}`;

export default function OrdersScreen({ perspective, userId, onOpenVerification }: OrdersScreenProps) {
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

  const handleCancel = (order: BuyerOrder) => {
    Alert.alert(t("cancelReservation"), t("cancelReservationAsk"), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("cancelReservation"),
        style: "destructive",
        onPress: async () => {
          try {
            await api.cancelOrder(order.id);
            void loadOrders(true);
          } catch (err: any) {
            Alert.alert(t("error"), err?.message || t("error"));
          }
        },
      },
    ]);
  };

  const handleReportProblem = async (order: BuyerOrder, reason: string, photoUri: string) => {
    if (!order.tracking_token) return;
    try {
      await api.reportProblem(order.tracking_token, reason);
      await api.uploadDisputePhoto(order.tracking_token, photoUri);
      setProblemOrder(null);
      Alert.alert(t("reportProblem"), t("reportProblemSent"));
      void loadOrders(true);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("error"));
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
          setPickupSale(null);
          Alert.alert(t("success"), t("courierPickedUp"));
        }
      } catch {
        // Try again on the next tick.
      }
    }, 3000);

    return () => clearInterval(timer);
  }, [pickupSaleId, t]);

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
    [isFarmer, t]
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
      data={orders}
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
          {isFarmer ? <HubPanel /> : null}
          {isFarmer && verification ? (
            <SalesCapBanner info={verification} onVerify={onOpenVerification} />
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
          onCancel={isFarmer ? undefined : handleCancel}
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
