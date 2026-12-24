import React, { useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "./FixedText";
import { GREECE_REGIONAL_UNITS } from "../data/greeceRegions";
import type { GreekRegionalUnit } from "../data/greeceRegions";
import { useLanguage } from "../i18n/LanguageContext";
import { uiTheme } from "../theme/uiTheme";

interface GreekRegionalUnitDropdownProps<T extends string> {
  value: T | "";
  onChange: (value: T) => void;
  placeholder: string;
  /** Choices to list; the regional units when left out. */
  options?: readonly T[];
  /** Shown when the search matches nothing. */
  emptyText?: string;
  /** Called when the list opens or its search box gets focus, with the dropdown's view. */
  onOpen?: (view: React.ComponentRef<typeof View> | null) => void;
  /** Show the search box (default true); short lists don't need it. */
  searchable?: boolean;
  /** Text shown for a choice, when it differs from its value. */
  labelOf?: (value: T) => string;
}

export default function GreekRegionalUnitDropdown<
  T extends string = GreekRegionalUnit,
>({
  value,
  onChange,
  placeholder,
  options,
  emptyText,
  onOpen,
  searchable = true,
  labelOf = (unit) => unit,
}: GreekRegionalUnitDropdownProps<T>) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const wrapperRef = useRef<React.ComponentRef<typeof View>>(null);

  const filteredUnits = useMemo(() => {
    const query = plain(search.trim());
    const list = (options ?? GREECE_REGIONAL_UNITS) as readonly T[];

    return list.filter((unit) => plain(unit).includes(query));
  }, [search, options]);

  const selectUnit = (unit: T) => {
    onChange(unit);
    setSearch("");
    setOpen(false);
  };

  return (
    <View style={styles.wrapper} ref={wrapperRef}>
      <Pressable
        style={[styles.trigger, open && styles.triggerOpen]}
        onPress={() => {
          if (!open) onOpen?.(wrapperRef.current);
          setOpen((current) => !current);
        }}
        accessibilityRole="button"
        accessibilityLabel={value ? labelOf(value) : placeholder}
        accessibilityState={{ expanded: open }}
      >
        <Text style={[styles.triggerText, !value && styles.placeholderText]}>
          {value ? labelOf(value) : placeholder}
        </Text>
        <Text style={styles.arrow}>{open ? "▲" : "▼"}</Text>
      </Pressable>

      {open ? (
        <View style={styles.menu}>
          {searchable ? (
          <TextInput
            style={styles.searchInput}
            placeholder={t("regionSearchPlaceholder")}
            value={search}
            onChangeText={setSearch}
            onFocus={() => onOpen?.(wrapperRef.current)}
            autoCapitalize="none"
          />
          ) : null}

          <ScrollView
            style={styles.list}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {filteredUnits.length === 0 ? (
              <Text style={styles.emptyText}>{emptyText ?? t("noRegionalUnitsFound")}</Text>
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
                      {labelOf(unit)}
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

/** Lower case without accents, so "αγρινιο" finds "Αγρινίου". */
function plain(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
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
    maxHeight: 230,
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