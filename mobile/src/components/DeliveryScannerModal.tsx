import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import {
  CameraView,
  useCameraPermissions,
  type BarcodeScanningResult,
} from "expo-camera";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

/** Must match DELIVERY_QR_PREFIX in backend/app/courier.py. */
export const DELIVERY_QR_PREFIX = "ROOT2TABLE-DELIVERY:";

interface DeliveryScannerModalProps {
  visible: boolean;
  onClose: () => void;
  /** Called once with the scanned delivery code; resolve when done. */
  onScanned: (code: string) => Promise<void>;
}

/** The buyer scans the courier's delivery QR to complete the order. */
export default function DeliveryScannerModal({
  visible,
  onClose,
  onScanned,
}: DeliveryScannerModalProps) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [wrongCode, setWrongCode] = useState(false);
  const handledRef = useRef(false);

  useEffect(() => {
    if (visible) {
      handledRef.current = false;
      setBusy(false);
      setWrongCode(false);
    }
  }, [visible]);

  const handleScan = async ({ data }: BarcodeScanningResult) => {
    if (handledRef.current) return;

    if (!data.startsWith(DELIVERY_QR_PREFIX)) {
      setWrongCode(true);
      return;
    }

    handledRef.current = true;
    setBusy(true);
    try {
      await onScanned(data);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        {permission?.granted ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
            onBarcodeScanned={busy ? undefined : handleScan}
          />
        ) : (
          <View style={styles.permissionBox}>
            <Text style={styles.permissionText}>
              {t("cameraPermissionNeeded")}
            </Text>
            {permission ? (
              <Pressable
                style={styles.permissionBtn}
                onPress={() => void requestPermission()}
              >
                <Text style={styles.permissionBtnText}>
                  {t("allowCamera")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}

        <View style={[styles.topBar, { paddingTop: insets.top + 12 }]}>
          <Text style={styles.title}>{t("scanDeliveryTitle")}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button">
            <Text style={styles.close}>{t("close")}</Text>
          </Pressable>
        </View>

        {permission?.granted ? <View style={styles.frame} /> : null}

        <View style={[styles.bottomBar, { paddingBottom: insets.bottom + 24 }]}>
          {busy ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <Text style={styles.hint}>
              {t(wrongCode ? "scanWrongCode" : "scanDeliveryHint")}
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#000000",
    justifyContent: "center",
    alignItems: "center",
  },
  topBar: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 20,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  title: {
    fontSize: 18,
    fontWeight: "700",
    color: "#ffffff",
  },
  close: {
    fontSize: 16,
    fontWeight: "600",
    color: "#ffffff",
  },
  frame: {
    width: 250,
    height: 250,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: "#ffffff",
  },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 18,
    paddingHorizontal: 24,
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  hint: {
    color: "#ffffff",
    fontSize: 15,
    textAlign: "center",
    lineHeight: 21,
  },
  permissionBox: {
    paddingHorizontal: 32,
    alignItems: "center",
    gap: 16,
  },
  permissionText: {
    color: "#ffffff",
    fontSize: 16,
    textAlign: "center",
  },
  permissionBtn: {
    backgroundColor: uiTheme.colors.primary,
    borderRadius: uiTheme.radius.pill,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  permissionBtnText: {
    color: "#ffffff",
    fontWeight: "700",
  },
});
