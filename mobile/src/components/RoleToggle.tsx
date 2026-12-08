import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

export type AppMode = "buyer" | "farmer";

interface Props {
  mode: AppMode;
  onChange: (mode: AppMode) => void;
}

/** Switch between buying and the farmer's own tools. */
export default function RoleToggle({ mode, onChange }: Props) {
  const { t } = useLanguage();
  const options: { key: AppMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { key: "buyer", label: t("modeBuyer"), icon: "bag-handle-outline" },
    { key: "farmer", label: t("modeFarmer"), icon: "storefront-outline" },
  ];

  return (
    <View style={styles.track} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.key === mode;
        return (
          <Pressable
            key={option.key}
            style={[styles.option, active && styles.optionActive]}
            onPress={() => !active && onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            hitSlop={4}
          >
            <Ionicons
              name={option.icon}
              size={15}
              color={active ? "#ffffff" : uiTheme.colors.primary}
            />
            <Text style={[styles.label, active && styles.labelActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    flexDirection: "row",
    padding: 3,
    borderRadius: 20,
    backgroundColor: "rgba(255, 255, 255, 0.92)",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 17,
  },
  optionActive: {
    backgroundColor: uiTheme.colors.primary,
  },
  label: {
    fontSize: 13,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  labelActive: {
    color: "#ffffff",
  },
});
