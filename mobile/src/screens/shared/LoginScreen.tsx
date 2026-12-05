import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import type { User } from "../../types";

interface LoginScreenProps {
  onSuccess: (user: User) => void;
}

export default function LoginScreen({ onSuccess }: LoginScreenProps) {
  const { t } = useLanguage();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password) {
      Alert.alert(t("error"), t("loginFieldsRequired"));
      return;
    }

    if (mode === "register" && !fullName.trim()) {
      Alert.alert(t("error"), t("fullNameRequired"));
      return;
    }

    setLoading(true);

    try {
      if (mode === "login") {
        const response = await api.login(cleanEmail, password);
        onSuccess(response.user);
      } else {
        const response = await api.register({
          email: cleanEmail,
          password,
          full_name: fullName.trim(),
        });
        onSuccess(response.user);
      }
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("loginFailed"));
    } finally {
      setLoading(false);
    }
  };

  const isLogin = mode === "login";

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.card}>
        <Text style={styles.title}>
          {t(isLogin ? "loginTitle" : "registerTitle")}
        </Text>

        <Text style={styles.subtitle}>
          {t(isLogin ? "loginSubtitle" : "registerSubtitle")}
        </Text>

        {!isLogin ? (
          <TextInput
            style={styles.input}
            placeholder={t("fullNamePlaceholder")}
            value={fullName}
            onChangeText={setFullName}
            autoCapitalize="words"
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
    </KeyboardAvoidingView>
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
    gap: 12,
    elevation: 2,
  },
  title: {
    fontSize: 24,
    fontWeight: "700",
    color: "#111827",
  },
  subtitle: {
    fontSize: 14,
    color: "#6b7280",
    marginBottom: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    backgroundColor: "#fff",
  },
  primaryBtn: {
    backgroundColor: "#15803d",
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: "center",
    marginTop: 6,
  },
  btnDisabled: {
    opacity: 0.6,
  },
  primaryBtnText: {
    color: "#ffffff",
    fontSize: 16,
    fontWeight: "700",
  },
  switchBtn: {
    alignItems: "center",
    paddingVertical: 6,
  },
  switchText: {
    color: "#15803d",
    fontWeight: "600",
    fontSize: 14,
  },
});