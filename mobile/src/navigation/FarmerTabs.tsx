import React, { useState } from "react";
import { StyleSheet, View } from "react-native";
import BottomNavBar, { FarmerTabKey } from "../components/BottomNavBar";
import FarmerCropScreen from "../screens/farmer/FarmerCropScreen";
import FarmerProfileScreen from "../screens/farmer/FarmerProfileScreen";
import { CatalogSearchItem, Farm, Product, User } from "../types";
import IncomingBidsScreen from "../screens/farmer/IncomingBidsScreen";

interface FarmerTabsProps {
  user: User;
  onSelectProduct: (item: CatalogSearchItem) => void;
  onSelectBatch: (batchId: number) => void;
  onOpenProfile?: () => void;
  onNavigateAddProduct: (params: {
    farms: Farm[];
    initialFarmId: number;
  }) => void;
  onNavigateAddBatch: (params: {
    farmId: number;
    product: Product;
  }) => void;
}

export default function FarmerTabs({
  user,
  onSelectBatch,
  onOpenProfile,
  onNavigateAddProduct,
  onNavigateAddBatch,
}: FarmerTabsProps) {
  const [activeTab, setActiveTab] = useState<FarmerTabKey>("bids");

  return (
    <View style={styles.container}>
      <View style={styles.screenArea}>
        {activeTab === "bids" && <IncomingBidsScreen />}

        {activeTab === "store" && (
          <FarmerProfileScreen
            farmerId={user.id}
            isOwner
            onOpenSettings={onOpenProfile}
            onNavigateAddProduct={onNavigateAddProduct}
            onNavigateAddBatch={onNavigateAddBatch}
          />
        )}

        {activeTab === "crop" && (
          <FarmerCropScreen
            farmerId={user.id}
            onSelectBatch={onSelectBatch}
            onOpenSettings={onOpenProfile}
          />
        )}
      </View>

      <BottomNavBar
        role="FARMER"
        activeTab={activeTab}
        onSelectTab={(tab) => setActiveTab(tab as FarmerTabKey)}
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
});