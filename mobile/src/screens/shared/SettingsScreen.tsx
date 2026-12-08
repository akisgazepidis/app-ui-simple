import React, { useState } from "react";
import {
  Alert,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/FixedText";
import { Ionicons } from "@expo/vector-icons";
import { User } from "../../types";
import { useLanguage } from "../../i18n/LanguageContext";
import { useLayoutEffect } from "react";
import { useNavigation } from "@react-navigation/native";
import { uiTheme } from "../../theme/uiTheme";
import BirthDateField from "../../components/BirthDateField";
import { api } from "../../api/client";

interface SettingsScreenProps {
  user: User;
  onLogout: () => void | Promise<void>;
  onOpenSavedFarmers: () => void;
  /** Called with the saved user after a profile change (e.g. birth date). */
  onUserUpdated?: (user: User) => void;
}

function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
export default function SettingsScreen({
  user,
  onLogout,
  onOpenSavedFarmers,
  onUserUpdated,
}: SettingsScreenProps) {
  const { language, changeLanguage, t } = useLanguage();
  const [birthDate, setBirthDate] = useState<Date | null>(
    user.birth_date ? new Date(`${user.birth_date}T00:00:00`) : null
  );

  const handleChangeBirthDate = async (date: Date) => {
    const previous = birthDate;
    setBirthDate(date);
    try {
      const updated = await api.updateMe({ birth_date: toIsoDate(date) });
      onUserUpdated?.(updated);
    } catch (err: any) {
      setBirthDate(previous);
      Alert.alert(t("error"), err?.message || t("error"));
    }
  };

  const navigation = useNavigation();

  useLayoutEffect(() => {
    navigation.setOptions({ title: t("settings") });
  }, [navigation, t]);

  return (
    <View style={styles.container}>
      <View style={styles.headerCard}>
        <View style={styles.avatarCircle}>
          <Ionicons name="person-outline" size={22} color="#15803d" />
        </View>
        <Text style={styles.name}>{user.full_name}</Text>
      </View>

      <View style={styles.menuList}>
        <Pressable
          style={styles.menuRow}
          onPress={onOpenSavedFarmers}
          accessibilityRole="button"
          accessibilityLabel={t("savedFarmers")}
        >
          <View style={styles.menuRowLeft}>
            <Ionicons name="heart-outline" size={20} color="#15803d" />
            <Text style={styles.menuText}>{t("savedFarmers")}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color="#9ca3af" />
        </Pressable>

        <View style={styles.languageRow}>
          <View style={styles.menuRowLeft}>
            <Ionicons name="calendar-outline" size={20} color="#15803d" />
            <Text style={styles.menuText}>{t("birthDatePlaceholder")}</Text>
          </View>
          <BirthDateField
            value={birthDate}
            onChange={(date) => void handleChangeBirthDate(date)}
            placeholder={t("birthDateAdd")}
            style={styles.birthDateBox}
          />
        </View>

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
  birthDateBox: {
    minWidth: 140,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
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
  logoutText: {
    fontSize: 15,
    fontWeight: "600",
    color: "#b91c1c",
  },
});