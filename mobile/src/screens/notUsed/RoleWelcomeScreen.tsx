import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text } from "../../components/FixedText";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User, UserRole } from "../../types";

interface RoleWelcomeScreenProps {
  user: User;
  onRoleSelected: (updatedUser: User) => void;
}

export default function RoleWelcomeScreen({
  user,
  onRoleSelected,
}: RoleWelcomeScreenProps) {
  const { t } = useLanguage();

  const [selectedRole, setSelectedRole] = useState<UserRole>(
    user.role || "FARMER"
  );
  const [saving, setSaving] = useState(false);

  const handleContinue = async () => {
    setSaving(true);

    try {
      const updatedUser = await api.updateMe({ role: selectedRole });
      onRoleSelected(updatedUser);
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("roleSaveFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.kicker}>{t("welcomeKicker")}</Text>

        <Text style={styles.title}>
          {t("welcomeGreeting")} {user.full_name}!
        </Text>

        <Text style={styles.subtitle}>{t("welcomeSubtitle")}</Text>

        <Pressable
          style={[
            styles.optionCard,
            selectedRole === "FARMER" && styles.optionCardActive,
          ]}
          onPress={() => setSelectedRole("FARMER")}
          disabled={saving}
        >
          <Text
            style={[
              styles.optionTitle,
              selectedRole === "FARMER" && styles.optionTitleActive,
            ]}
          >
            {t("roleFarmer")}
          </Text>
          <Text
            style={[
              styles.optionDesc,
              selectedRole === "FARMER" && styles.optionDescActive,
            ]}
          >
            {t("roleFarmerDescription")}
          </Text>
        </Pressable>

        <Pressable
          style={[
            styles.optionCard,
            selectedRole === "BUYER" && styles.optionCardActive,
          ]}
          onPress={() => setSelectedRole("BUYER")}
          disabled={saving}
        >
          <Text
            style={[
              styles.optionTitle,
              selectedRole === "BUYER" && styles.optionTitleActive,
            ]}
          >
            {t("roleBuyer")}
          </Text>
          <Text
            style={[
              styles.optionDesc,
              selectedRole === "BUYER" && styles.optionDescActive,
            ]}
          >
            {t("roleBuyerDescription")}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.primaryBtn, saving && styles.btnDisabled]}
          onPress={handleContinue}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {t("continueButton")}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f6f7f9",
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
    gap: 14,
    elevation: 2,
  },
  kicker: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.8,
    color: "#15803d",
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#111827",
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: "#4b5563",
  },
  optionCard: {
    borderWidth: 1.5,
    borderColor: "#d1d5db",
    borderRadius: 12,
    padding: 14,
    gap: 4,
    backgroundColor: "#ffffff",
  },
  optionCardActive: {
    borderColor: "#15803d",
    backgroundColor: "#f0fdf4",
  },
  optionTitle: {
    fontSize: 17,
    fontWeight: "700",
    color: "#111827",
  },
  optionTitleActive: {
    color: "#14532d",
  },
  optionDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: "#6b7280",
  },
  optionDescActive: {
    color: "#166534",
  },
  primaryBtn: {
    backgroundColor: "#15803d",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 4,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
});