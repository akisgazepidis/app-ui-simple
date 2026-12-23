import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../../components/FixedText";
import SalesCapBanner from "../../components/SalesCapBanner";
import VerifiedBadge from "../../components/VerifiedBadge";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { SellerType, VerificationInfo } from "../../types";
import { uiTheme } from "../../theme/uiTheme";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { errorText, formStyles as s } from "./formStyles";

/** The farmer (or cooperative) checks the ΑΦΜ against ΑΑΔΕ's registry to get the badge. */
export default function VerificationScreen() {
  const { t } = useLanguage();
  const [info, setInfo] = useState<VerificationInfo | null>(null);
  const [vatNumber, setVatNumber] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [busy, setBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const cooperative = info?.seller_type === "COOPERATIVE";

  useEffect(() => {
    let alive = true;
    api
      .getVerification()
      .then((fresh) => {
        if (!alive) return;
        setInfo(fresh);
        setVatNumber((current) => current || fresh.vat_number || "");
      })
      .then(() => api.getMe())
      .then((me) => {
        if (alive && me?.business_name) setBusinessName((current) => current || me.business_name);
      })
      .catch((err) => Alert.alert(t("error"), errorText(err, t("error"))));
    return () => {
      alive = false;
    };
  }, [t]);

  const chooseSellerType = async (type: SellerType) => {
    if (!info || info.seller_type === type || switching) return;
    setSwitching(true);
    try {
      await api.updateMe({ seller_type: type });
      setInfo({ ...info, seller_type: type });
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
    } finally {
      setSwitching(false);
    }
  };

  const verify = async () => {
    const digits = vatNumber.replace(/\D/g, "");
    if (digits.length !== 9) {
      Alert.alert(t("error"), t("accountVatInvalid"));
      return;
    }
    if (cooperative && !businessName.trim()) {
      Alert.alert(t("error"), t("cooperativeNameMissing"));
      return;
    }
    setBusy(true);
    try {
      const result = await api.verifyMe(digits, cooperative ? businessName.trim() : undefined);
      setInfo(result);
      if (result.status === "VERIFIED") {
        Alert.alert(t("verifiedTitle"), t("verifiedBody"));
      }
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
    } finally {
      setBusy(false);
    }
  };

  if (!info) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={uiTheme.colors.primary} />
      </View>
    );
  }

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content} {...KEYBOARD_SCROLL_PROPS}>
      {info.status === "VERIFIED" ? (
        <View style={styles.statusCard}>
          <VerifiedBadge cooperative={cooperative} />
          <Text style={s.body}>{t("verifiedBody")}</Text>
          {info.registered_name ? (
            <Text style={s.hint}>
              {t("verificationRegisteredAs")}: {info.registered_name}
              {info.vat_number ? ` · ΑΦΜ ${info.vat_number}` : ""}
            </Text>
          ) : null}
        </View>
      ) : info.status === "PENDING_REVIEW" ? (
        <View style={styles.statusCard}>
          <View style={styles.row}>
            <Ionicons name="time-outline" size={20} color="#b45309" />
            <Text style={styles.statusTitle}>{t("verificationPendingTitle")}</Text>
          </View>
          <Text style={s.body}>{t("verificationPendingBody")}</Text>
          {info.note ? <Text style={s.hint}>{info.note}</Text> : null}
        </View>
      ) : (
        <>
          <Text style={s.label}>{t("sellerTypeLabel")}</Text>
          <View style={styles.segment} accessibilityRole="radiogroup">
            {(["FARMER", "COOPERATIVE"] as const).map((type) => {
              const selected = (info.seller_type ?? "FARMER") === type;
              return (
                <Pressable
                  key={type}
                  style={[styles.segmentItem, selected && styles.segmentItemActive]}
                  onPress={() => void chooseSellerType(type)}
                  disabled={switching}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                >
                  <Ionicons
                    name={type === "COOPERATIVE" ? "people" : "person"}
                    size={16}
                    color={selected ? "#fff" : uiTheme.colors.text}
                  />
                  <Text style={[styles.segmentText, selected && styles.segmentTextActive]}>
                    {t(type === "COOPERATIVE" ? "sellerTypeCooperative" : "sellerTypeFarmer")}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Text style={s.body}>{t(cooperative ? "cooperativeIntro" : "verificationIntro")}</Text>
          <Text style={s.hint}>{t(cooperative ? "cooperativeWhy" : "verificationWhy")}</Text>
          {info.note ? (
            <View style={styles.noteCard}>
              <Text style={styles.noteText}>{info.note}</Text>
            </View>
          ) : null}
          <Text style={s.label}>{t("accountVatNumber")}</Text>
          <TextInput
            style={s.input}
            value={vatNumber}
            onChangeText={setVatNumber}
            keyboardType="number-pad"
            maxLength={11}
            placeholder="123456789"
          />
          {cooperative ? (
            <>
              <Text style={s.label}>{t("cooperativeName")}</Text>
              <TextInput
                style={s.input}
                value={businessName}
                onChangeText={setBusinessName}
                placeholder={t("cooperativeNamePlaceholder")}
                maxLength={255}
              />
            </>
          ) : null}
          <Pressable
            style={[s.primaryBtn, busy && s.btnDisabled]}
            onPress={() => void verify()}
            disabled={busy}
            accessibilityRole="button"
          >
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>{t("verifyAccount")}</Text>}
          </Pressable>
        </>
      )}

      <View style={styles.cap}>
        <SalesCapBanner info={info} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: uiTheme.colors.background,
  },
  statusCard: {
    gap: 10,
    padding: 16,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  statusTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  noteCard: {
    padding: 12,
    borderRadius: uiTheme.radius.control,
    backgroundColor: "#fef3c7",
  },
  noteText: {
    fontSize: 14,
    color: "#92400e",
  },
  cap: {
    marginTop: 8,
  },
  segment: {
    gap: 8,
  },
  segmentItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: uiTheme.radius.control,
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    backgroundColor: uiTheme.colors.surface,
  },
  segmentItemActive: {
    backgroundColor: uiTheme.colors.primary,
    borderColor: uiTheme.colors.primary,
  },
  segmentText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.text,
  },
  segmentTextActive: {
    color: "#fff",
  },
});
