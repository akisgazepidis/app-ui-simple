import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User } from "../../types";

interface BuyerOnboardingScreenProps {
  user: User;
  onCompleted: (updatedUser: User) => void;
}

export default function BuyerOnboardingScreen({
  user,
  onCompleted,
}: BuyerOnboardingScreenProps) {
  const { t } = useLanguage();

  const [businessName, setBusinessName] = useState(user.business_name || "");
  const [region, setRegion] = useState(user.region || "");
  const [saving, setSaving] = useState(false);

  const handleFinish = async () => {
    setSaving(true);

    try {
      const updatedUser = await api.updateMe({
        business_name: businessName.trim() || null,
        region: region.trim() || null,
        onboarding_completed: true,
      });

      onCompleted(updatedUser);
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("onboardingCompleteFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.kicker}>{t("buyerOnboardingKicker")}</Text>

        <Text style={styles.title}>{t("buyerOnboardingTitle")}</Text>

        <Text style={styles.subtitle}>
          {t("buyerOnboardingSubtitle")}
        </Text>

        <Text style={styles.label}>{t("businessNameLabel")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("businessNamePlaceholder")}
          value={businessName}
          onChangeText={setBusinessName}
        />

        <Text style={styles.label}>{t("regionOptionalLabel")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("regionPlaceholder")}
          value={region}
          onChangeText={setRegion}
        />

        <Pressable
          style={[styles.primaryBtn, saving && styles.btnDisabled]}
          onPress={handleFinish}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {t("finishOnboarding")}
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
    padding: 20,
    justifyContent: "center",
  },
  card: {
    backgroundColor: "#ffffff",
    borderRadius: 16,
    padding: 20,
    gap: 10,
    elevation: 2,
  },
  kicker: {
    fontSize: 12,
    fontWeight: "700",
    color: "#15803d",
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: "#111827",
  },
  subtitle: {
    fontSize: 14,
    color: "#4b5563",
    lineHeight: 20,
    marginBottom: 4,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#374151",
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    backgroundColor: "#fff",
  },
  primaryBtn: {
    backgroundColor: "#15803d",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 8,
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