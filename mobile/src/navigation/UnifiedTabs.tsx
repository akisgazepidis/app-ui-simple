import React, { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { AppMode } from "../components/RoleToggle";
import BottomNavBar, {
  type TabKey,
} from "../components/BottomNavBar";
import BuyerCatalogScreen from "../screens/buyer/HomeScreen";
import MyFarmersScreen from "../screens/buyer/MyFarmersScreen";
import OrdersScreen from "../screens/shared/OrdersScreen";
import FarmerProfileScreen from "../screens/farmer/FarmerProfileScreen";
import FarmerCropScreen from "../screens/farmer/FarmerCropScreen";
import CategoryHarvestsScreen from "../screens/buyer/CategoryHarvestsScreen";
import SearchScreen from "../screens/buyer/SearchScreen";
import type { Batch, CatalogSearchItem, Farm, Product, User } from "../types";
import type { EarthCategory } from "../data/earthProductCategories";
import { useLanguage } from "../i18n/LanguageContext";
import { api } from "../api/client";
import { uiTheme } from "../theme/uiTheme";

type ScreenKey = TabKey;

const FARMER_TABS: TabKey[] = ["farm", "harvests", "sales"];
const modeStorageKey = (userId: number) => `appMode:${userId}`;
const firstTab = (mode: AppMode): ScreenKey => (mode === "farmer" ? "farm" : "home");

interface UnifiedTabsProps {
  user: User;
  onSelectProduct: (item: CatalogSearchItem) => void;
  /** A product of one farmer: choose harvest, quality and size before buying. */
  onChooseHarvest: (batches: Batch[], initialBatchId?: number) => void;
  onSelectFarmer: (farmerId: number, farmId?: number | null) => void;
  onOpenProfile: () => void;
  onLogout: () => Promise<void> | void;
  onOpenCart: () => void;
  /** Farmer: the verification screen (badge, no sales cap). */
  onOpenVerification: () => void;
  /** A farmer's reviews (from the stars on the profile). */
  onOpenReviews: (farmerId: number) => void;
  onNavigateAddProduct: (params: {
    farms: Farm[];
    initialFarmId: number;
  }) => void;
  onNavigateAddBatch: (params: {
    farmId: number;
    product: Product;
  }) => void;
  onEditBatch?: (batch: Batch) => void;
  onActivateFarmer?: () => void;
  initialTab?: "harvests" | "my-orders" | "farm" | "sales";
  initialTabRequestId?: number;
  // Farm to scroll to when the farm tab is opened from another screen.
  initialFarmId?: number | null;
  /** Changes (timestamp) right after farmer activation: the new tabs sparkle. */
  celebrateFarmerTabs?: number;
}

export default function UnifiedTabs({
  user,
  onSelectProduct,
  onChooseHarvest,
  onSelectFarmer,
  onOpenProfile,
  onLogout,
  onOpenCart,
  onOpenVerification,
  onOpenReviews,
  onNavigateAddProduct,
  onNavigateAddBatch,
  onEditBatch,
  onActivateFarmer,
  initialTab,
  initialTabRequestId,
  initialFarmId = null,
  celebrateFarmerTabs,
}: UnifiedTabsProps) {
  const [activeScreen, setActiveScreen] = useState<ScreenKey>("home");
  // Buyer or farmer: each mode has its own tabs. Only farmers can switch.
  const [savedMode, setModeState] = useState<AppMode>("buyer");
  const mode: AppMode = user.farmer_enabled ? savedMode : "buyer";

  // Red counter on the farmer's Sales tab: sales still to take to the courier.
  const [salesToHandOver, setSalesToHandOver] = useState(0);
  const countSales = useCallback((sales: { dropoff_deadline?: string | null }[]) => {
    setSalesToHandOver(sales.filter((sale) => !!sale.dropoff_deadline).length);
  }, []);
  useEffect(() => {
    if (!user.farmer_enabled) return;
    let alive = true;
    const refresh = () =>
      api.getMySales().then((sales) => alive && countSales(sales)).catch(() => {});
    void refresh();
    const timer = setInterval(refresh, 60_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [user.farmer_enabled, activeScreen, countSales]);
  const modeRef = useRef<AppMode>("buyer");
  // Tabs that just appeared; each stops sparkling once the user opens it.
  const [sparkleTabs, setSparkleTabs] = useState<TabKey[]>([]);

  const setMode = useCallback(
    (next: AppMode) => {
      modeRef.current = next;
      setModeState(next);
      AsyncStorage.setItem(modeStorageKey(user.id), next).catch(() => {});
    },
    [user.id]
  );

  // Open in the mode the user last used.
  useEffect(() => {
    if (!user.farmer_enabled) return;
    let cancelled = false;
    AsyncStorage.getItem(modeStorageKey(user.id))
      .then((saved) => {
        if (cancelled || saved !== "farmer" || modeRef.current === "farmer") return;
        modeRef.current = "farmer";
        setModeState("farmer");
        setActiveScreen((current) => (current === "home" ? "farm" : current));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user.id, user.farmer_enabled]);

  // Right after farmer activation: open the farmer tabs, new ones sparkling.
  const [celebrated, setCelebrated] = useState<number | undefined>(undefined);
  if (celebrateFarmerTabs !== celebrated) {
    setCelebrated(celebrateFarmerTabs);
    if (celebrateFarmerTabs) {
      setModeState("farmer");
      setActiveScreen("farm");
      setSparkleTabs(["harvests", "sales"]);
    }
  }
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  useEffect(() => {
    if (celebrateFarmerTabs) {
      AsyncStorage.setItem(modeStorageKey(user.id), "farmer").catch(() => {});
    }
  }, [celebrateFarmerTabs, user.id]);
  const [selectedCategory, setSelectedCategory] =
    useState<EarthCategory | null>(null);
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  // The full-screen search box with the recent searches.
  const [searchOpen, setSearchOpen] = useState(false);
  const [selectedHarvestProduct, setSelectedHarvestProduct] = useState<
    string | null
  >(null);
  // The category/search results screen replaces the home screen while open.
  const showResults = !!(selectedCategory || searchQuery || selectedHarvestProduct);

  const closeResults = () => {
    setSearchOpen(false);
    setSelectedCategory(null);
    setSearchQuery(null);
    setSelectedHarvestProduct(null);
  };
  const handledInitialTabRequest = useRef<number | null>(null);
  const focusedOnce = useRef(false);
  // Farm to scroll to, only for the visit right after adding a product.
  // Cleared when the user leaves the farm tab, so later visits start at
  // the top like normal.
  const [farmScrollTarget, setFarmScrollTarget] = useState<number | null>(
    null
  );

  useFocusEffect(
    useCallback(() => {
      if (
        initialTab &&
        initialTabRequestId !== undefined &&
        handledInitialTabRequest.current !== initialTabRequestId
      ) {
        handledInitialTabRequest.current = initialTabRequestId;
        closeResults();
        setFarmScrollTarget(initialTab === "farm" ? initialFarmId : null);
        const tabMode: AppMode = FARMER_TABS.includes(initialTab) ? "farmer" : "buyer";
        if (tabMode !== modeRef.current) setMode(tabMode);
        setActiveScreen(initialTab);
        return;
      }

      // Only on the first visit: coming back from a pushed screen (a farmer's
      // profile, the cart) keeps the tab and the results the user left.
      if (initialTabRequestId === undefined && !focusedOnce.current) {
        setActiveScreen(firstTab(modeRef.current));
      }
      focusedOnce.current = true;
    }, [initialTab, initialTabRequestId, initialFarmId, setMode])
  );

  const handleSelectTab = (tab: TabKey) => {
    if (
      tab === "home" ||
      tab === "my-farmers" ||
      tab === "my-orders" ||
      tab === "farm" ||
      tab === "harvests" ||
      tab === "sales"
    ) {
      closeResults();
      setSparkleTabs((current) => current.filter((key) => key !== tab));
      if (tab !== "farm") setFarmScrollTarget(null);
      setActiveScreen(tab);
    }
  };

  const handleChangeMode = (next: AppMode) => {
    closeResults();
    setFarmScrollTarget(null);
    setMode(next);
    setActiveScreen(firstTab(next));
  };
  const modeToggle = user.farmer_enabled
    ? { mode, onChangeMode: handleChangeMode }
    : {};

  const insets = useSafeAreaInsets();
  const { t } = useLanguage();

  return (
    <View style={styles.container}>
      {activeScreen !== "home" && activeScreen !== "farm" ? (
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
        {activeScreen === "home" && searchOpen ? (
          <SearchScreen
            userId={user.id}
            onBack={() => setSearchOpen(false)}
            onSelectFarmer={onSelectFarmer}
            onSearch={(query) => {
              setSearchQuery(query);
              setSearchOpen(false);
            }}
          />
        ) : activeScreen === "home" && showResults ? (
          <CategoryHarvestsScreen
            key={
              searchQuery
                ? `search:${searchQuery}`
                : selectedHarvestProduct
                  ? `product:${selectedHarvestProduct}`
                  : `category:${selectedCategory}`
            }
            initialCategory={searchQuery || selectedHarvestProduct ? null : selectedCategory}
            searchQuery={searchQuery ?? undefined}
            initialProduct={selectedHarvestProduct ?? undefined}
            onBack={closeResults}
            onOpenSettings={onOpenProfile}
            onOpenCart={onOpenCart}
            onChooseHarvest={onChooseHarvest}
            onSelectFarmer={onSelectFarmer}
            currentUserId={user.id}
          />
        ) : activeScreen === "home" ? (
          <BuyerCatalogScreen
            user={user}
            onSelectFarmer={onSelectFarmer}
            onSelectProduct={onSelectProduct}
            onOpenProfile={onOpenProfile}
            onLogout={onLogout}
            onOpenCart={onOpenCart}
            onActivateFarmer={onActivateFarmer}
            onSelectCategory={setSelectedCategory}
            onOpenSearch={() => setSearchOpen(true)}
            onSelectHarvestProduct={setSelectedHarvestProduct}
            {...modeToggle}
          />
        ) : null}

        {activeScreen === "my-farmers" ? (
          <MyFarmersScreen
            userId={user.id}
            onSelectFarmer={onSelectFarmer}
          />
        ) : null}

        {activeScreen === "my-orders" ? (
          <OrdersScreen perspective="buyer" userId={user.id} />
        ) : null}

        {activeScreen === "farm" ? (
          <FarmerProfileScreen
            // Remount on each request so the new product shows and the
            // screen scrolls to the farm it was added to.
            key={`farm-${initialTabRequestId ?? 0}`}
            farmerId={user.id}
            initialFarmId={farmScrollTarget}
            currentUserId={user.id}
            isOwner
            onOpenSettings={onOpenProfile}
            onNavigateAddProduct={onNavigateAddProduct}
            onNavigateAddBatch={onNavigateAddBatch}
            onOpenReviews={onOpenReviews}
            {...modeToggle}
          />
        ) : null}

        {activeScreen === "harvests" ? (
          <FarmerCropScreen
            farmerId={user.id}
            onEditBatch={onEditBatch}
          />
        ) : null}

        {activeScreen === "sales" ? (
          <OrdersScreen
            perspective="farmer"
            userId={user.id}
            onSalesLoaded={countSales}
            onOpenVerification={onOpenVerification}
          />
        ) : null}
      </View>

      {!(activeScreen === "home" && showResults) ? (
        <BottomNavBar
          mode={mode}
          activeTab={activeScreen}
          onSelectTab={handleSelectTab}
          sparkleTabs={sparkleTabs}
          badges={{ sales: salesToHandOver }}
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