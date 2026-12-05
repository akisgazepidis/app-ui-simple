import React, { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import BottomNavBar, {
  type TabKey,
  type UnifiedTabKey,
} from "../components/BottomNavBar";
import BuyerCatalogScreen from "../screens/buyer/HomeScreen";
import MyFarmersScreen from "../screens/buyer/MyFarmersScreen";
import MyBidsScreen from "../screens/buyer/MyBidsScreen";
import FarmerProfileScreen from "../screens/farmer/FarmerProfileScreen";
import FarmerCropScreen from "../screens/farmer/FarmerCropScreen";
import IncomingBidsScreen from "../screens/farmer/IncomingBidsScreen";
import type { CatalogSearchItem, Farm, Product, User } from "../types";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLanguage } from "../i18n/LanguageContext";

type ScreenKey = "home" | UnifiedTabKey;

interface UnifiedTabsProps {
  user: User;
  onSelectProduct: (item: CatalogSearchItem) => void;
  onSelectBatch: (batchId: number) => void;
  onSelectFarmer: (farmerId: number, farmId?: number | null) => void;
  onOpenProfile: () => void;
  onLogout: () => Promise<void> | void;
  onNavigateAddProduct: (params: {
    farms: Farm[];
    initialFarmId: number;
  }) => void;
  onNavigateAddBatch: (params: {
    farmId: number;
    product: Product;
  }) => void;
  onActivateFarmer?: () => void;
}

export default function UnifiedTabs({
  user,
  onSelectProduct,
  onSelectBatch,
  onSelectFarmer,
  onOpenProfile,
  onLogout,
  onNavigateAddProduct,
  onNavigateAddBatch,
  onActivateFarmer,
}: UnifiedTabsProps) {
  const [activeScreen, setActiveScreen] = useState<ScreenKey>("home");

  useFocusEffect(
    useCallback(() => {
      setActiveScreen("home");
    }, [])
  );

  const handleSelectTab = (tab: TabKey) => {
    if (
      tab === "home" ||
      tab === "my-farmers" ||
      tab === "my-bids" ||
      tab === "farm" ||
      tab === "harvests" ||
      tab === "farmer-offers"
    ) {
      setActiveScreen(tab);
    }
  };

  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  return (
    <View style={styles.container}>
    {activeScreen !== "home" && (
      <View
        style={[
          styles.backHeader,
          {
            height: insets.top + 48,
            paddingTop: insets.top,
          },
        ]}
      >
        <Pressable
          style={styles.settingsButton}
          onPress={onOpenProfile}
          accessibilityRole="button"
          accessibilityLabel={t("settings")}
          hitSlop={8}
        >
          <Ionicons name="person-outline" size={22} color="#111827" />
        </Pressable>
      </View>
    )}

      <View style={styles.screenArea}>
        {activeScreen === "home" && (
          <BuyerCatalogScreen
            user={user}
            onSelectFarmer={onSelectFarmer}
            onSelectProduct={onSelectProduct}
            onSelectBatch={onSelectBatch}
            onOpenProfile={onOpenProfile}
            onLogout={onLogout}
            onActivateFarmer={onActivateFarmer}
          />
        )}

        {activeScreen === "my-farmers" && (
          <MyFarmersScreen
            userId={user.id}
            onSelectFarmer={onSelectFarmer}
          />
        )}

        {activeScreen === "my-bids" && <MyBidsScreen />}

        {activeScreen === "farm" && (
          <FarmerProfileScreen
            farmerId={user.id}
            currentUserId={user.id}
            isOwner
            onNavigateAddProduct={onNavigateAddProduct}
            onNavigateAddBatch={onNavigateAddBatch}
          />
        )}

        {activeScreen === "harvests" && (
          <FarmerCropScreen
            farmerId={user.id}
            onSelectBatch={onSelectBatch}
          />
        )}

        {activeScreen === "farmer-offers" && <IncomingBidsScreen />}
      </View>

      <BottomNavBar
        farmerEnabled={user.farmer_enabled}
        activeTab={activeScreen}
        onSelectTab={handleSelectTab}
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
  backHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: 24,
    backgroundColor: "#f6f7f9",
  },
  settingsButton: {
    padding: 8,
  },
  backButton: {
    alignSelf: "flex-start",
    padding: 8,
  },
});