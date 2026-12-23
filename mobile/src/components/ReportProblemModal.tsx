import * as ImagePicker from "expo-image-picker";
import React, { useState } from "react";
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import type { BuyerOrder } from "../types";
import { uiTheme } from "../theme/uiTheme";

/** The buyer describes what went wrong with an order. */
export default function ReportProblemModal({
  order,
  onClose,
  onSubmit,
}: {
  order: BuyerOrder | null;
  onClose: () => void;
  onSubmit: (order: BuyerOrder, reason: string, photoUri: string) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [photoUri, setPhotoUri] = useState<string | null>(null);

  const pickPhoto = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(t("error"), t("photoLibraryPermissionRequired"));
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!result.canceled && result.assets[0]) setPhotoUri(result.assets[0].uri);
  };

  const close = () => {
    setReason("");
    setPhotoUri(null);
    onClose();
  };

  const send = async () => {
    if (!order || !reason.trim() || !photoUri) return;
    setSending(true);
    try {
      await onSubmit(order, reason.trim(), photoUri);
      setReason("");
      setPhotoUri(null);
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={!!order} transparent animationType="fade" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>{t("reportProblem")}</Text>
          {order ? (
            <Text style={styles.subtitle}>
              {order.product_name} · {Number(order.quantity_kg)} kg · {order.farm_name}
            </Text>
          ) : null}
          <Text style={styles.hint}>{t("reportProblemHint")}</Text>
          <TextInput
            style={styles.input}
            value={reason}
            onChangeText={setReason}
            placeholder={t("reportProblemPlaceholder")}
            placeholderTextColor={uiTheme.colors.muted}
            multiline
            maxLength={2000}
          />
          <Pressable style={styles.photoBtn} onPress={() => void pickPhoto()} disabled={sending}>
            <Text style={styles.secondaryText}>{t(photoUri ? "problemPhotoChange" : "problemPhotoAdd")}</Text>
          </Pressable>
          {photoUri ? <Image source={{ uri: photoUri }} style={styles.photo} /> : null}
          <View style={styles.actions}>
            <Pressable style={styles.secondary} onPress={close} disabled={sending}>
              <Text style={styles.secondaryText}>{t("cancel")}</Text>
            </Pressable>
            <Pressable
              style={[styles.primary, (!reason.trim() || !photoUri || sending) && styles.disabled]}
              onPress={() => void send()}
              disabled={!reason.trim() || !photoUri || sending}
            >
              {sending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.primaryText}>{t("reportProblemSend")}</Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 20,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  sheet: {
    gap: 10,
    padding: 18,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.background,
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: uiTheme.colors.text,
  },
  hint: {
    fontSize: 13,
    lineHeight: 18,
    color: uiTheme.colors.muted,
  },
  input: {
    minHeight: 100,
    textAlignVertical: "top",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    padding: 12,
    fontSize: 15,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.surface,
  },
  photoBtn: {
    alignSelf: "flex-start",
    paddingVertical: 8,
  },
  photo: {
    width: "100%",
    height: 140,
    borderRadius: uiTheme.radius.control,
  },
  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
  },
  secondary: {
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  secondaryText: {
    fontSize: 15,
    fontWeight: "600",
    color: uiTheme.colors.muted,
  },
  primary: {
    minWidth: 120,
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: uiTheme.radius.control,
    backgroundColor: "#b91c1c",
  },
  primaryText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700",
  },
  disabled: {
    opacity: 0.5,
  },
});
