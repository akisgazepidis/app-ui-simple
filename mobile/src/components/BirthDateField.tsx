import React, { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import DateTimePicker, {
  type DateTimePickerEvent,
} from "@react-native-community/datetimepicker";
import { Ionicons } from "@expo/vector-icons";
import { Text } from "./FixedText";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

const MIN_AGE = 16;

interface BirthDateFieldProps {
  value: Date | null;
  onChange: (date: Date) => void;
  placeholder: string;
}

/**
 * Tappable field that opens a day / month / year wheel, so going back
 * decades is a quick flick of the year wheel instead of paging months.
 */
export default function BirthDateField({
  value,
  onChange,
  placeholder,
}: BirthDateFieldProps) {
  const { t, language } = useLanguage();
  const [open, setOpen] = useState(false);

  const today = new Date();
  const maximumDate = new Date(
    today.getFullYear() - MIN_AGE,
    today.getMonth(),
    today.getDate()
  );
  const minimumDate = new Date(1900, 0, 1);
  // Start the wheels at a typical adult age when nothing is picked yet.
  const [draft, setDraft] = useState<Date>(
    value ?? new Date(today.getFullYear() - 35, 0, 1)
  );

  const locale = language === "el" ? "el-GR" : "en-GB";
  const label = value
    ? `${value.getDate()}-${value.getMonth() + 1}-${value.getFullYear()}`
    : placeholder;

  const handleAndroidChange = (event: DateTimePickerEvent, date?: Date) => {
    setOpen(false);
    if (event.type === "set" && date) onChange(date);
  };

  return (
    <>
      <Pressable
        style={styles.field}
        onPress={() => {
          setDraft(value ?? draft);
          setOpen(true);
        }}
        accessibilityRole="button"
      >
        <Text style={[styles.fieldText, !value && styles.placeholder]}>
          {label}
        </Text>
        <Ionicons name="calendar-outline" size={20} color={uiTheme.colors.primary} />
      </Pressable>

      {open && Platform.OS === "android" ? (
        <DateTimePicker
          value={draft}
          mode="date"
          display="spinner"
          maximumDate={maximumDate}
          minimumDate={minimumDate}
          onChange={handleAndroidChange}
        />
      ) : null}

      {Platform.OS === "ios" ? (
        <Modal
          visible={open}
          transparent
          animationType="slide"
          onRequestClose={() => setOpen(false)}
        >
          <Pressable style={styles.backdrop} onPress={() => setOpen(false)} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Text style={styles.cancelText}>{t("cancel")}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  onChange(draft);
                  setOpen(false);
                }}
                hitSlop={10}
              >
                <Text style={styles.doneText}>OK</Text>
              </Pressable>
            </View>
            <View style={styles.pickerWrap}>
            <DateTimePicker
              style={styles.picker}
              value={draft}
              mode="date"
              display="spinner"
              locale={locale}
              themeVariant="light"
              textColor={uiTheme.colors.text}
              maximumDate={maximumDate}
              minimumDate={minimumDate}
              onChange={(_event, date) => {
                if (date) setDraft(date);
              }}
            />
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: uiTheme.colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  fieldText: {
    fontSize: 15,
    color: uiTheme.colors.text,
  },
  placeholder: {
    color: "#9ca3af",
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(17, 24, 39, 0.35)",
  },
  sheet: {
    backgroundColor: uiTheme.colors.surface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 28,
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  pickerWrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  picker: {
    width: "100%",
    height: 216,
  },
  cancelText: {
    fontSize: 16,
    color: uiTheme.colors.muted,
  },
  doneText: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
});
