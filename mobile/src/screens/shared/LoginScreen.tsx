import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { errorText } from "../account/formStyles";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User } from "../../types";
import { uiTheme } from "../../theme/uiTheme";
import BirthDateField from "../../components/BirthDateField";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";

interface LoginScreenProps {
  /** isNewAccount is true right after sign-up, false after a normal login. */
  onSuccess: (user: User, isNewAccount: boolean) => void;
  onForgotPassword: (email: string) => void;
}

export default function LoginScreen({ onSuccess, onForgotPassword }: LoginScreenProps) {
  const { t } = useLanguage();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthDate, setBirthDate] = useState<Date | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      Alert.alert(t("error"), t("loginFieldsRequired"));
      return;
    }

    if (mode === "register" && (!firstName.trim() || !lastName.trim())) {
      Alert.alert(t("error"), t("fullNameRequired"));
      return;
    }

    if (mode === "register" && !birthDate) {
      Alert.alert(t("error"), t("birthDateRequired"));
      return;
    }

    setLoading(true);

    try {
      if (mode === "login") {
        const response = await api.login(cleanEmail, password);
        onSuccess(response.user, false);
      } else {
        const response = await api.register({
          email: cleanEmail,
          password,
          full_name: `${firstName.trim()} ${lastName.trim()}`,
          birth_date: birthDate
            ? `${birthDate.getFullYear()}-${String(birthDate.getMonth() + 1).padStart(2, "0")}-${String(birthDate.getDate()).padStart(2, "0")}`
            : undefined,
        });
        onSuccess(response.user, true);
      }
    } catch (err: any) {
      Alert.alert(t("error"), errorText(err, t("loginFailed")));
    } finally {
      setLoading(false);
    }
  };

  const isLogin = mode === "login";

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.container}
      {...KEYBOARD_SCROLL_PROPS}
    >
      <View style={styles.card}>
        <Text style={styles.title}>
          {t(isLogin ? "loginTitle" : "registerTitle")}
        </Text>

        <Text style={styles.subtitle}>
          {t(isLogin ? "loginSubtitle" : "registerSubtitle")}
        </Text>

        {!isLogin ? (
          <View style={styles.nameRow}>
            <TextInput
              style={[styles.input, styles.nameInput]}
              placeholder={t("firstNamePlaceholder")}
              value={firstName}
              onChangeText={setFirstName}
              autoCapitalize="words"
              textContentType="givenName"
              autoComplete="name-given"
            />
            <TextInput
              style={[styles.input, styles.nameInput]}
              placeholder={t("lastNamePlaceholder")}
              value={lastName}
              onChangeText={setLastName}
              autoCapitalize="words"
              textContentType="familyName"
              autoComplete="name-family"
            />
          </View>
        ) : null}

        {!isLogin ? (
          <BirthDateField
            value={birthDate}
            onChange={setBirthDate}
            placeholder={t("birthDatePlaceholder")}
          />
        ) : null}

        <TextInput
          style={styles.input}
          placeholder={t("emailPlaceholder")}
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />

        <TextInput
          style={styles.input}
          placeholder={t("passwordPlaceholder")}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
        />

        {isLogin ? (
          <Pressable
            style={styles.forgotBtn}
            onPress={() => onForgotPassword(email.trim().toLowerCase())}
            disabled={loading}
            accessibilityRole="button"
          >
            <Text style={styles.switchText}>{t("forgotPassword")}</Text>
          </Pressable>
        ) : null}

        <Pressable
          style={[styles.primaryBtn, loading && styles.btnDisabled]}
          onPress={handleSubmit}
          disabled={loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.primaryBtnText}>
              {t(isLogin ? "loginButton" : "registerButton")}
            </Text>
          )}
        </Pressable>

        <Pressable
          style={styles.switchBtn}
          onPress={() => setMode(isLogin ? "register" : "login")}
          disabled={loading}
        >
          <Text style={styles.switchText}>
            {t(isLogin ? "noAccountPrompt" : "hasAccountPrompt")}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  nameRow: {
    flexDirection: "row",
    gap: 10,
  },
  nameInput: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  container: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 20,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 20,
    gap: 12,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  primaryBtn: {
    backgroundColor: uiTheme.colors.primary,
    paddingVertical: 14,
    borderRadius: uiTheme.radius.control,
    alignItems: "center",
    marginTop: 6,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: uiTheme.colors.surface,
    fontSize: 16,
    fontWeight: "700",
  },
  forgotBtn: {
    alignSelf: "flex-end",
    paddingVertical: 2,
  },
  switchBtn: {
    alignItems: "center",
    paddingVertical: 6,
  },
  switchText: {
    color: uiTheme.colors.primary,
    fontWeight: "600",
    fontSize: 14,
  },
});