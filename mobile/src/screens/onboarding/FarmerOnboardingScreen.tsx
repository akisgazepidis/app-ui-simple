import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User } from "../../types";
import GreekRegionalUnitDropdown from "../../components/GreekRegionalUnitDropdown";
import { getGreekRegionalUnit } from "../../data/greeceRegions";
import type { GreekRegionalUnit } from "../../data/greeceRegions";
import { uiTheme } from "../../theme/uiTheme";

interface FarmerOnboardingScreenProps {
  user: User;
  onCompleted: (updatedUser: User) => void;
}

export default function FarmerOnboardingScreen({
  user,
  onCompleted,
}: FarmerOnboardingScreenProps) {
  const { t } = useLanguage();

  const [farmName, setFarmName] = useState("");
  const [altitude, setAltitude] = useState("");
  const [productInput, setProductInput] = useState("");
  const [products, setProducts] = useState<string[]>([]);
  const [savedFarmsCount, setSavedFarmsCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [region, setRegion] = useState<GreekRegionalUnit | "">(() => getGreekRegionalUnit(user.region));

  const handleAddProduct = () => {
    const trimmedProduct = productInput.trim();
    if (!trimmedProduct) return;

    setProducts((currentProducts) => [...currentProducts, trimmedProduct]);
    setProductInput("");
  };

  const handleRemoveProduct = (index: number) => {
    setProducts((currentProducts) =>
      currentProducts.filter((_, productIndex) => productIndex !== index)
    );
  };

  const persistCurrentFarmIfEntered = async (): Promise<boolean> => {
    const cleanName = farmName.trim();
    const cleanRegion = region.trim();

    if (!cleanName) return false;

    if (!cleanRegion) {
      throw new Error(t("farmNameRegionRequired"));
    }

    const cleanAltitude = altitude.trim();
    const parsedAltitude = cleanAltitude ? Number(cleanAltitude) : null;

    if (cleanAltitude && (parsedAltitude === null || !Number.isFinite(parsedAltitude))) {
      throw new Error(t("altitudeMustBeNumber"));
    }

    const createdFarm = await api.createFarm({
      name: cleanName,
      region: cleanRegion,
      altitude_m: parsedAltitude,
    });

    const allProducts = [...products];
    if (productInput.trim()) {
      allProducts.push(productInput.trim());
    }

    if (allProducts.length > 0 && createdFarm?.id) {
      await api.addFarmProductsBulk(
        createdFarm.id,
        allProducts.map((name) => ({ name }))
      );
    }

    setSavedFarmsCount((count) => count + 1);
    setFarmName("");
    setAltitude("");
    setProductInput("");
    setProducts([]);

    return true;
  };

  const handleSaveAndAddAnotherFarm = async () => {
    setSaving(true);

    try {
      await persistCurrentFarmIfEntered();
      Alert.alert(t("success"), t("farmAddedMessage"));
    } catch (err: any) {
      Alert.alert(
        t("error"),
        err?.message || t("farmSaveFailed")
      );
    } finally {
      setSaving(false);
    }
  };

  const handleFinishOnboarding = async () => {
    setSaving(true);

    try {
      const farmSavedNow = await persistCurrentFarmIfEntered();

      if (savedFarmsCount === 0 && !farmSavedNow) {
        throw new Error(t("atLeastOneFarmRequired"));
      }

      const updatedUser = await api.updateMe({
        region: region.trim() || user.region || null,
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
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.card}>
        <Text style={styles.kicker}>{t("farmerOnboardingKicker")}</Text>
        <Text style={styles.title}>{t("farmerOnboardingTitle")}</Text>
        <Text style={styles.subtitle}>{t("farmerOnboardingSubtitle")}</Text>

        {savedFarmsCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {t("savedFarmsCountLabel")} {savedFarmsCount}
            </Text>
          </View>
        ) : null}

        <Text style={styles.label}>{t("farmNameLabel")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("farmNamePlaceholder")}
          value={farmName}
          onChangeText={setFarmName}
        />

        <Text style={styles.label}>{t("regionalUnitLabel")}</Text>
        <GreekRegionalUnitDropdown
          value={region}
          onChange={(unit) => setRegion(unit)}
          placeholder={t("regionalUnitPlaceholder")}
        />

        <Text style={styles.label}>{t("altitudeOptionalLabel")}</Text>
        <TextInput
          style={styles.input}
          placeholder={t("altitudePlaceholder")}
          value={altitude}
          onChangeText={setAltitude}
          keyboardType="numeric"
        />

        <Text style={styles.label}>{t("farmProductsOptionalLabel")}</Text>
        <View style={styles.row}>
          <TextInput
            style={[styles.input, styles.flexInput]}
            placeholder={t("farmProductsPlaceholder")}
            value={productInput}
            onChangeText={setProductInput}
            onSubmitEditing={handleAddProduct}
          />
          <Pressable
            style={styles.addBtn}
            onPress={handleAddProduct}
            disabled={saving}
          >
            <Text style={styles.addBtnText}>
              {t("addFarmProductButton")}
            </Text>
          </Pressable>
        </View>

        {products.length > 0 ? (
          <View style={styles.chipsWrap}>
            {products.map((item, index) => (
              <Pressable
                key={`${item}-${index}`}
                style={styles.chip}
                onPress={() => handleRemoveProduct(index)}
                disabled={saving}
              >
                <Text style={styles.chipText}>{item} ×</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        <Pressable
          style={[styles.secondaryBtn, saving && styles.btnDisabled]}
          onPress={handleSaveAndAddAnotherFarm}
          disabled={saving}
        >
          <Text style={styles.secondaryBtnText}>
            {t("saveAndAddFarmButton")}
          </Text>
        </Pressable>

        <Pressable
          style={[styles.primaryBtn, saving && styles.btnDisabled]}
          onPress={handleFinishOnboarding}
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
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: uiTheme.colors.background,
    padding: 20,
    justifyContent: "center",
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 20,
    gap: 10,
  },
  kicker: {
    fontSize: 12,
    fontWeight: "700",
    color: uiTheme.colors.primary,
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    lineHeight: 20,
    marginBottom: 4,
  },
  badge: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: uiTheme.radius.control,
  },
  badgeText: {
    color: uiTheme.colors.primary,
    fontWeight: "600",
    fontSize: 13,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: uiTheme.colors.text,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  row: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  flexInput: {
    flex: 1,
  },
  addBtn: {
    backgroundColor: uiTheme.colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: uiTheme.radius.control,
  },
  addBtnText: {
    fontWeight: "700",
    color: uiTheme.colors.primary,
    fontSize: 13,
  },
  chipsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  chip: {
    backgroundColor: uiTheme.colors.primarySoft,
    borderRadius: uiTheme.radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipText: {
    color: uiTheme.colors.primary,
    fontSize: 13,
    fontWeight: "500",
  },
  secondaryBtn: {
    borderWidth: 1,
    borderColor: uiTheme.colors.primary,
    paddingVertical: 12,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 8,
  },
  secondaryBtnText: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
    fontSize: 14,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 4,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: uiTheme.colors.surface,
    fontSize: 16,
    fontWeight: "700",
  },
});