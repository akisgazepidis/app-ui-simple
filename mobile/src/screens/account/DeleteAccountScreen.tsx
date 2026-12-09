import React, { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView } from "react-native";
import { Text, TextInput } from "../../components/FixedText";
import { api } from "../../api/client";
import { useLanguage } from "../../i18n/LanguageContext";
import { KEYBOARD_SCROLL_PROPS } from "../../utils/keyboard";
import { errorText, formStyles as s } from "./formStyles";

/** Deletes the account for good, after the password and a last confirmation. */
export default function DeleteAccountScreen({ onDeleted }: { onDeleted: () => void | Promise<void> }) {
  const { t } = useLanguage();
  const [password, setPassword] = useState("");
  const [deleting, setDeleting] = useState(false);

  const remove = async () => {
    setDeleting(true);
    try {
      await api.deleteAccount(password);
      Alert.alert(t("deleteAccount"), t("deleteAccountDone"));
      await onDeleted();
    } catch (err) {
      Alert.alert(t("error"), errorText(err, t("error")));
      setDeleting(false);
    }
  };

  const confirm = () =>
    Alert.alert(t("deleteAccountConfirmTitle"), t("deleteAccountConfirmBody"), [
      { text: t("cancel"), style: "cancel" },
      { text: t("deleteAccountButton"), style: "destructive", onPress: () => void remove() },
    ]);

  return (
    <ScrollView style={s.scroll} contentContainerStyle={s.content} {...KEYBOARD_SCROLL_PROPS}>
      <Text style={s.body}>{t("deleteAccountIntro")}</Text>
      <Text style={s.body}>{t("deleteAccountItems")}</Text>
      <Text style={s.hint}>{t("deleteAccountKept")}</Text>
      <Text style={[s.label, { marginTop: 8 }]}>{t("deleteAccountPassword")}</Text>
      <TextInput
        style={s.input}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        textContentType="password"
      />
      <Pressable
        style={[s.dangerBtn, (deleting || !password) && s.btnDisabled]}
        onPress={confirm}
        disabled={deleting || !password}
        accessibilityRole="button"
      >
        {deleting ? <ActivityIndicator color="#fff" /> : <Text style={s.primaryBtnText}>{t("deleteAccount")}</Text>}
      </Pressable>
    </ScrollView>
  );
}
