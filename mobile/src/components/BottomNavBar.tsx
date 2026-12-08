import React from "react";
import {
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "./FixedText";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  useLanguage,
  type TranslationKey,
} from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";
import SparkleBadge from "./SparkleBadge";

export type FarmerTabKey = "bids" | "store" | "crop";
export type BuyerTabKey = "home" | "bids" | "my-farmers";
export type UnifiedTabKey =
  | "my-farmers"
  | "my-orders"
  | "farm"
  | "harvests"
  | "sales";

export type TabKey = FarmerTabKey | BuyerTabKey | UnifiedTabKey;

interface BottomNavBarProps {
  role?: "FARMER" | "BUYER";
  farmerEnabled?: boolean;
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  /** Newly unlocked tabs that should sparkle until opened. */
  sparkleTabs?: TabKey[];
}

interface TabItem {
  key: TabKey;
  labelKey: TranslationKey;
  renderIcon: (focused: boolean) => React.ReactNode;
}

const farmerTabs: TabItem[] = [
  {
    key: "store",
    labelKey: "store",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "storefront" : "storefront-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "crop",
    labelKey: "crop",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "leaf" : "leaf-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "bids",
    labelKey: "bids",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "pricetags" : "pricetags-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
];

const buyerTabs: TabItem[] = [
  {
    key: "home",
    labelKey: "home",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "home" : "home-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "bids",
    labelKey: "myBids",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "pricetags" : "pricetags-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "my-farmers",
    labelKey: "producers",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "heart" : "heart-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
];

const unifiedBuyerTabs: TabItem[] = [
  {
    key: "home",
    labelKey: "home",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "home" : "home-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "my-orders",
    labelKey: "tabPurchases",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "bag-handle" : "bag-handle-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
];

const unifiedFarmerTabs: TabItem[] = [
  {
    key: "farm",
    labelKey: "store",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "storefront" : "storefront-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "harvests",
    labelKey: "crop",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "leaf" : "leaf-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
  {
    key: "sales",
    labelKey: "tabSales",
    renderIcon: (focused) => (
      <Ionicons
        name={focused ? "receipt" : "receipt-outline"}
        size={30}
        color={focused ? uiTheme.colors.primary : uiTheme.colors.muted}
      />
    ),
  },
];

export default function BottomNavBar({
  role,
  farmerEnabled,
  activeTab,
  onSelectTab,
  sparkleTabs = [],
}: BottomNavBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const tabs =
    farmerEnabled === undefined
      ? role === "FARMER"
        ? farmerTabs
        : buyerTabs
      : [
          ...unifiedBuyerTabs,
          ...(farmerEnabled ? unifiedFarmerTabs : []),
        ];
  return (
    <View
      style={[
        styles.container,
        {
          paddingBottom: 8,
          marginBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      {tabs.map((tab) => {
        const focused = activeTab === tab.key;
        const label = t(tab.labelKey);

        return (
          <Pressable
            key={tab.key}
            style={styles.tabBtn}
            onPress={() => onSelectTab(tab.key)}
            accessibilityRole="button"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
          >
            {sparkleTabs.includes(tab.key) ? (
              <SparkleBadge>{tab.renderIcon(focused)}</SparkleBadge>
            ) : (
              tab.renderIcon(focused)
            )}
            <Text
              style={[styles.label, focused && styles.labelActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    marginHorizontal: 18,
    marginTop: 8,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 8,
    borderRadius: 32,
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 5,
  },
  tabBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    paddingVertical: 2,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  labelActive: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
});