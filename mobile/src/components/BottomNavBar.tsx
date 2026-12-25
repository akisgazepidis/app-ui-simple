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
import CountBadge from "./CountBadge";
import type { AppMode } from "./RoleToggle";

export type TabKey =
  | "home"
  | "my-farmers"
  | "my-orders"
  | "farm"
  | "harvests"
  | "sales";

interface BottomNavBarProps {
  /** Buyer tabs, or the farmer's own tabs: never both. */
  mode?: AppMode;
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  /** Newly unlocked tabs that should sparkle until opened. */
  sparkleTabs?: TabKey[];
  /** Red counters on tabs, e.g. the farmer's orders still to hand over. */
  badges?: Partial<Record<TabKey, number>>;
}

interface TabItem {
  key: TabKey;
  labelKey: TranslationKey;
  renderIcon: (focused: boolean) => React.ReactNode;
}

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
  mode = "buyer",
  activeTab,
  onSelectTab,
  sparkleTabs = [],
  badges = {},
}: BottomNavBarProps) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const tabs = mode === "farmer" ? unifiedFarmerTabs : unifiedBuyerTabs;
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
            accessibilityLabel={badges[tab.key] ? `${label}: ${badges[tab.key]}` : label}
          >
            <View>
              {sparkleTabs.includes(tab.key) ? (
                <SparkleBadge>{tab.renderIcon(focused)}</SparkleBadge>
              ) : (
                tab.renderIcon(focused)
              )}
              <CountBadge count={badges[tab.key] ?? 0} style={styles.tabBadge} />
            </View>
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
  tabBadge: {
    top: -2,
    right: -8,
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