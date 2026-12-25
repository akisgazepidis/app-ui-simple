import React from "react";
import { Pressable, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import CountBadge from "./CountBadge";
import { useCart } from "../cart/CartContext";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

/** Round cart icon for the top bar, with how many lots are in it. */
export default function CartButton({ onPress }: { onPress: () => void }) {
  const { items } = useCart();
  const { t } = useLanguage();
  const count = items.length;

  return (
    <Pressable
      style={styles.button}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count ? `${t("cart")}: ${count} ${t("productsCountWord")}` : t("cart")}
      hitSlop={8}
    >
      <Ionicons name="cart-outline" size={21} color={uiTheme.colors.primary} />
      <CountBadge count={count} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
});
