import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView } from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User } from "../../types";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { errorText, formStyles as s } from "./formStyles";

type Props = {
  initialEmail?: string;
  /** The new password is set and the user is signed in. */
  onSignedIn: (user: User) => void;
};

/** Forgotten password: a 6-digit code by email, then a new password. */
export default function ForgotPasswordScreen({ initialEmail = "", onSignedIn }: Props) {
  const { t } = useLanguage();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const cleanEmail = email.trim().toLowerCase();

  const sendCode = async () => {
    if (!cleanEmail.includes("@")) {
      Alert.alert(t("error"), t("loginFieldsRequired"));
      return;
    }
    setBusy(true);
    try {
      await api.requestPasswordReset(cleanEmail);
      setStep("code");
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      Alert.alert(t("error"), t("resetCodeInvalid"));
      return;
    }
    if (password.length < 8) {
      Alert.alert(t("error"), t("passwordTooShort"));
      return;
    }
    if (password !== repeat) {
      Alert.alert(t("error"), t("passwordsDontMatch"));
      return;
    }
    setBusy(true);
    try {
      const response = await api.confirmPasswordReset(cleanEmail, code.trim(), password);
      onSignedIn(response.user);
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
      setBusy(false);
    }
  };

  if (step === "email") {
    return (
      <ScrollView style={s.scroll} contentContainerStyle={s.content} {...KEYBOARD_SCROLL_PROPS}>
        <Text style={s.body}>{t("resetEmailHint")}</Text>
        <TextInput
          style={s.input}
          placeholder={t("emailPlaceholder")}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="emailAddress"
        />
        <Pressable
          style={[s.primaryBtn, busy && s.btnDisabled]}
          onPress={() => void sendCode()}
          disabled={busy}
          accessibilityRole="button"
        >
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>{t("resetSendCode")}</Text>}
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content} {...KEYBOARD_SCROLL_PROPS}>
      <Text style={s.body}>{t("resetCodeHint").replace("{email}", cleanEmail)}</Text>
      <TextInput
        style={s.input}
        placeholder={t("resetCodePlaceholder")}
        value={code}
        onChangeText={setCode}
        keyboardType="number-pad"
        maxLength={6}
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
      />
      <TextInput
        style={s.input}
        placeholder={t("newPassword")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="newPassword"
      />
      <TextInput
        style={s.input}
        placeholder={t("repeatNewPassword")}
        value={repeat}
        onChangeText={setRepeat}
        secureTextEntry
        textContentType="newPassword"
      />
      <Pressable
        style={[s.primaryBtn, busy && s.btnDisabled]}
        onPress={() => void confirm()}
        disabled={busy}
        accessibilityRole="button"
      >
        {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>{t("resetConfirm")}</Text>}
      </Pressable>
      <Pressable style={s.linkBtn} onPress={() => void sendCode()} disabled={busy}>
        <Text style={s.linkText}>{t("resetResend")}</Text>
      </Pressable>
      <Pressable style={s.linkBtn} onPress={() => setStep("email")} disabled={busy}>
        <Text style={s.linkText}>{t("resetChangeEmail")}</Text>
      </Pressable>
    </ScrollView>
  );
}
