import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView } from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { errorText, formStyles as s } from "./formStyles";

/** The signed-in user picks a new password, after typing the current one. */
export default function ChangePasswordScreen({ onDone }: { onDone: () => void }) {
  const { t } = useLanguage();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    if (next.length < 8) {
      Alert.alert(t("error"), t("passwordTooShort"));
      return;
    }
    if (next !== repeat) {
      Alert.alert(t("error"), t("passwordsDontMatch"));
      return;
    }
    setSaving(true);
    try {
      await api.changePassword(current, next);
      Alert.alert(t("changePassword"), t("passwordChanged"), [{ text: "OK", onPress: onDone }]);
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content} {...KEYBOARD_SCROLL_PROPS}>
      <TextInput
        style={s.input}
        placeholder={t("currentPassword")}
        value={current}
        onChangeText={setCurrent}
        secureTextEntry
        textContentType="password"
      />
      <TextInput
        style={s.input}
        placeholder={t("newPassword")}
        value={next}
        onChangeText={setNext}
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
        style={[s.primaryBtn, (saving || !current || !next) && s.btnDisabled]}
        onPress={() => void handleSave()}
        disabled={saving || !current || !next}
        accessibilityRole="button"
      >
        {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>{t("changePassword")}</Text>}
      </Pressable>
    </ScrollView>
  );
}
