import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import BottomNavBar, { BuyerTabKey } from "../components/BottomNavBar";
import BuyerCatalogScreen from "../screens/buyer/HomeScreen";
import MyFarmersScreen from "../screens/buyer/MyFarmersScreen";
import { CatalogSearchItem, User } from "../types";
import MyBidsScreen from "../screens/buyer/MyBidsScreen";

interface BuyerTabsProps {
  user: User;
  onSelectProduct: (item: CatalogSearchItem) => void;
  onSelectBatch: (batchId: number) => void;
  onSelectFarmer: (farmerId: number, farmId?: number | null) => void;
  onOpenProfile?: () => void;
  onLogout: () => Promise<void> | void;
}

export default function BuyerTabs({
  user,
  onSelectProduct,
  onSelectBatch,
  onOpenProfile,
  onSelectFarmer,
  onLogout,
}: BuyerTabsProps) {
  const [activeTab, setActiveTab] = useState<BuyerTabKey>("home");

  return (
    <View style={styles.container}>
      <View style={styles.screenArea}>
        {activeTab === "home" && (
          <BuyerCatalogScreen
            user={user}
            onSelectProduct={onSelectProduct}
            onSelectBatch={onSelectBatch}
            onOpenProfile={onOpenProfile}
            onLogout={onLogout}
          />
        )}

        {activeTab === "bids" && (
          <MyBidsScreen />
        )}

        {activeTab === "my-farmers" && (
          <MyFarmersScreen
            userId={user.id}
            onSelectFarmer={onSelectFarmer}
          />
        )}
      </View>

      <BottomNavBar
        role="BUYER"
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab as BuyerTabKey)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f6f7f9",
  },
  screenArea: {
    flex: 1,
  },
  placeholder: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
    gap: 8,
  },
  placeholderTitle: {
    fontSize: 18,
    fontWeight: "700",
    color: "#111827",
  },
  placeholderSub: {
    fontSize: 14,
    color: "#6b7280",
    textAlign: "center",
  },
});