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
import { useLanguage } from "../../i18n/LanguageContext";
import type { BuyerOrder, FarmerSale } from "../../types";
import { uiTheme } from "../../theme/uiTheme";

interface OrdersScreenProps {
  /**
   * "buyer": the purchases the user made ("My purchases").
   * "farmer": the purchases made from the user's harvests ("Sales").
   */
  perspective: "buyer" | "farmer";
}

export default function OrdersScreen({ perspective }: OrdersScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const isFarmer = perspective === "farmer";

  const [orders, setOrders] = useState<(BuyerOrder | FarmerSale)[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadOrders = useCallback(
    async (isRefresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);

      try {
        setOrders(isFarmer ? await api.getMySales() : await api.getMyOrders());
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
        <View style={styles.headerCard}>
          <Text style={styles.title}>
            {t(isFarmer ? "salesTitle" : "myOrdersTitle")}
          </Text>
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
        <OrderCard order={item} perspective={perspective} />
      )}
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
});
