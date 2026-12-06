import React, { useCallback, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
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
import CategoryHarvestsScreen from "../screens/buyer/CategoryHarvestsScreen";
import type { CatalogSearchItem, Farm, Product, User } from "../types";
import type { EarthCategory } from "../data/earthProductCategories";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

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
  initialTab?: "harvests";
  initialTabRequestId?: number;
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
  initialTab,
  initialTabRequestId,
}: UnifiedTabsProps) {
  const [activeScreen, setActiveScreen] = useState<ScreenKey>("home");
  const [selectedCategory, setSelectedCategory] =
    useState<EarthCategory | null>(null);
  const handledInitialTabRequest = useRef<number | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (
        initialTab === "harvests" &&
        initialTabRequestId !== undefined &&
        handledInitialTabRequest.current !== initialTabRequestId
      ) {
        handledInitialTabRequest.current = initialTabRequestId;
        setSelectedCategory(null);
        setActiveScreen("harvests");
        return;
      }

      if (initialTabRequestId === undefined) {
        setActiveScreen("home");
      }
    }, [initialTab, initialTabRequestId])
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
      setSelectedCategory(null);
      setActiveScreen(tab);
    }
  };

  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  return (
    <View style={styles.container}>
      {activeScreen !== "home" ? (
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
      ) : null}

      <View style={styles.screenArea}>
        {activeScreen === "home" && selectedCategory ? (
          <CategoryHarvestsScreen
            initialCategory={selectedCategory}
            onBack={() => setSelectedCategory(null)}
            onOpenSettings={onOpenProfile}
            onSelectBatch={onSelectBatch}
          />
        ) : activeScreen === "home" ? (
          <BuyerCatalogScreen
            user={user}
            onSelectFarmer={onSelectFarmer}
            onSelectProduct={onSelectProduct}
            onSelectBatch={onSelectBatch}
            onOpenProfile={onOpenProfile}
            onLogout={onLogout}
            onActivateFarmer={onActivateFarmer}
            onSelectCategory={setSelectedCategory}
          />
        ) : null}

        {activeScreen === "my-farmers" ? (
          <MyFarmersScreen
            userId={user.id}
            onSelectFarmer={onSelectFarmer}
          />
        ) : null}

        {activeScreen === "my-bids" ? <MyBidsScreen /> : null}

        {activeScreen === "farm" ? (
          <FarmerProfileScreen
            farmerId={user.id}
            currentUserId={user.id}
            isOwner
            onNavigateAddProduct={onNavigateAddProduct}
            onNavigateAddBatch={onNavigateAddBatch}
          />
        ) : null}

        {activeScreen === "harvests" ? (
          <FarmerCropScreen
            farmerId={user.id}
            onSelectBatch={onSelectBatch}
          />
        ) : null}

        {activeScreen === "farmer-offers" ? <IncomingBidsScreen /> : null}
      </View>

      {!(activeScreen === "home" && selectedCategory) ? (
        <BottomNavBar
          farmerEnabled={user.farmer_enabled}
          activeTab={activeScreen}
          onSelectTab={handleSelectTab}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  screenArea: {
    flex: 1,
  },
  backHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    paddingHorizontal: 24,
    backgroundColor: uiTheme.colors.background,
  },
  settingsButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  backButton: {
    alignSelf: "flex-start",
    padding: 8,
  },
});