import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { GREECE_REGIONAL_UNITS } from "../data/greeceRegions";
import type { GreekRegionalUnit } from "../data/greeceRegions";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

interface GreekRegionalUnitDropdownProps {
  value: GreekRegionalUnit | "";
  onChange: (value: GreekRegionalUnit) => void;
  placeholder: string;
}

export default function GreekRegionalUnitDropdown({
  value,
  onChange,
  placeholder,
}: GreekRegionalUnitDropdownProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filteredUnits = useMemo(() => {
    const query = search.trim().toLowerCase();

    return GREECE_REGIONAL_UNITS.filter((unit) =>
      unit.toLowerCase().includes(query)
    );
  }, [search]);

  const selectUnit = (unit: GreekRegionalUnit) => {
    onChange(unit);
    setSearch("");
    setOpen(false);
  };

  return (
    <View style={styles.wrapper}>
      <Pressable
        style={[styles.trigger, open && styles.triggerOpen]}
        onPress={() => setOpen((current) => !current)}
        accessibilityRole="button"
        accessibilityLabel={value || placeholder}
        accessibilityState={{ expanded: open }}
      >
        <Text style={[styles.triggerText, !value && styles.placeholderText]}>
          {value || placeholder}
        </Text>
        <Text style={styles.arrow}>{open ? "▲" : "▼"}</Text>
      </Pressable>

      {open ? (
        <View style={styles.menu}>
          <TextInput
            style={styles.searchInput}
            placeholder={t("regionSearchPlaceholder")}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
          />

          <ScrollView
            style={styles.list}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {filteredUnits.length === 0 ? (
              <Text style={styles.emptyText}>{t("noRegionalUnitsFound")}</Text>
            ) : (
              filteredUnits.map((unit) => {
                const selected = unit === value;

                return (
                  <Pressable
                    key={unit}
                    style={[styles.option, selected && styles.optionSelected]}
                    onPress={() => selectUnit(unit)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selected && styles.optionTextSelected,
                      ]}
                    >
                      {unit}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  trigger: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: uiTheme.colors.surface,
  },
  triggerOpen: {
    borderColor: uiTheme.colors.primary,
  },
  triggerText: {
    color: uiTheme.colors.text,
    fontSize: 15,
  },
  placeholderText: {
    color: uiTheme.colors.muted,
  },
  arrow: {
    color: uiTheme.colors.muted,
    fontSize: 11,
  },
  menu: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.card,
    backgroundColor: uiTheme.colors.surface,
    padding: 8,
    gap: 8,
    elevation: 3,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: uiTheme.colors.outline,
    borderRadius: uiTheme.radius.control,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: uiTheme.colors.text,
    backgroundColor: uiTheme.colors.background,
  },
  list: {
    maxHeight: 190,
  },
  emptyText: {
    padding: 10,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  option: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: uiTheme.radius.control,
  },
  optionSelected: {
    backgroundColor: uiTheme.colors.primarySoft,
  },
  optionText: {
    color: uiTheme.colors.text,
    fontSize: 14,
  },
  optionTextSelected: {
    color: uiTheme.colors.primary,
    fontWeight: "700",
  },
});