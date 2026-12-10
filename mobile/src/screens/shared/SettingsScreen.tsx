import React, { useLayoutEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "../../components/FixedText";
import { Ionicons } from "@expo/vector-icons";
import { User } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { useNavigation } from "@react-navigation/native";
import { uiTheme } from "../../theme/uiTheme";

interface SettingsScreenProps {
  user: User;
  onLogout: () => void | Promise<void>;
  onOpenSavedFarmers: () => void;
  onOpenPersonalInfo: () => void;
  onChangePassword: () => void;
  onDeleteAccount: () => void;
  /** Farmers only: verify the account. */
  onOpenVerification?: () => void;
}

export default function SettingsScreen({
  user,
  onLogout,
  onOpenSavedFarmers,
  onOpenPersonalInfo,
  onChangePassword,
  onDeleteAccount,
  onOpenVerification,
}: SettingsScreenProps) {
  const { language, changeLanguage, t } = useLanguage();
  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("settings") });
  }, [navigation, t]);

  const menuRow = (icon: React.ComponentProps<typeof Ionicons>["name"], label: string, onPress: () => void) => (
    <Pressable style={styles.menuRow} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <View style={styles.menuRowLeft}>
        <Ionicons name={icon} size={20} color="#15803d" />
        <Text style={styles.menuText}>{label}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <View style={styles.avatarCircle}>
          <Ionicons name="person-outline" size={22} color="#15803d" />
        </View>
        <Text style={styles.name}>{user.full_name}</Text>
      </View>

      <View style={styles.menuList}>
        {menuRow("person-outline", t("accountPersonalInfo"), onOpenPersonalInfo)}
        {menuRow("heart-outline", t("savedFarmers"), onOpenSavedFarmers)}
        {menuRow("key-outline", t("changePassword"), onChangePassword)}
        {user.farmer_enabled && onOpenVerification
          ? menuRow("shield-checkmark-outline", t("verificationMenu"), onOpenVerification)
          : null}

        <View style={styles.languageRow}>
          <View style={styles.menuRowLeft}>
            <Ionicons name="language-outline" size={20} color="#15803d" />
            <Text style={styles.menuText}>{t("language")}</Text>
          </View>

          <View style={styles.languageOptions}>
            <Pressable
              style={[
                styles.languageButton,
                language === "el" && styles.languageButtonSelected,
              ]}
              onPress={() => void changeLanguage("el")}
              accessibilityRole="button"
              accessibilityState={{ selected: language === "el" }}
              accessibilityLabel={t("greek")}
            >
              <Text
                style={[
                  styles.languageButtonText,
                  language === "el" && styles.languageButtonTextSelected,
                ]}
              >
                Ελληνικά
              </Text>
            </Pressable>

            <Pressable
              style={[
                styles.languageButton,
                language === "en" && styles.languageButtonSelected,
              ]}
              onPress={() => void changeLanguage("en")}
              accessibilityRole="button"
              accessibilityState={{ selected: language === "en" }}
              accessibilityLabel={t("english")}
            >
              <Text
                style={[
                  styles.languageButtonText,
                  language === "en" && styles.languageButtonTextSelected,
                ]}
              >
                English
              </Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          style={styles.menuRow}
          onPress={onLogout}
          accessibilityRole="button"
          accessibilityLabel={t("logout")}
        >
          <View style={styles.menuRowLeft}>
            <Ionicons name="log-out-outline" size={20} color="#b91c1c" />
            <Text style={styles.logoutText}>{t("logout")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
        </Pressable>
      </View>

      <Pressable
        style={styles.deleteBtn}
        onPress={onDeleteAccount}
        accessibilityRole="button"
        accessibilityLabel={t("deleteAccount")}
      >
        <Text style={styles.deleteText}>{t("deleteAccount")}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  headerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 18,
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  menuList: {
    paddingTop: 4,
  },
  languageRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 15,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
    backgroundColor: "transparent",
  },
  menuRowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  menuText: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  languageOptions: {
    flexDirection: "row",
    gap: 8,
  },
  languageButton: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: uiTheme.radius.pill,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.surface,
  },
  languageButtonSelected: {
    borderColor: uiTheme.colors.primary,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  languageButtonText: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  languageButtonTextSelected: {
    color: uiTheme.colors.primary,
  },
  deleteBtn: {
    alignSelf: "center",
    marginTop: 28,
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  deleteText: {
    fontSize: 14,
    fontWeight: "600",
    color: "#b91c1c",
  },
  logoutText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#b91c1c",
  },
});