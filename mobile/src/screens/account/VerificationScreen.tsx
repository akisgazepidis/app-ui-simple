import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../../components/FixedText";
import SalesCapBanner from "../../components/SalesCapBanner";
import VerifiedBadge from "../../components/VerifiedBadge";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { VerificationInfo } from "../../types";
import { uiTheme } from "../../theme/uiTheme";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { errorText, formStyles as s } from "./formStyles";

/** The farmer checks their ΑΦΜ against ΑΑΔΕ's registry to get the badge. */
export default function VerificationScreen() {
  const { t } = useLanguage();
  const [info, setInfo] = useState<VerificationInfo | null>(null);
  const [vatNumber, setVatNumber] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    api
      .getVerification()
      .then((fresh) => {
        if (!alive) return;
        setInfo(fresh);
        setVatNumber((current) => current || fresh.vat_number || "");
      })
      .catch((err) => Alert.alert(t("error"), errorText(err, t("error"))));
    return () => {
      alive = false;
    };
  }, [t]);

  const verify = async () => {
    const digits = vatNumber.replace(/\D/g, "");
    if (digits.length !== 9) {
      Alert.alert(t("error"), t("accountVatInvalid"));
      return;
    }
    setBusy(true);
    try {
      const result = await api.verifyMe(digits);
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
          <VerifiedBadge />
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
          <Text style={s.body}>{t("verificationIntro")}</Text>
          <Text style={s.hint}>{t("verificationWhy")}</Text>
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
});
