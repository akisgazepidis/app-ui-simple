import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Text, TextInput } from "./FixedText";
import { EARTH_PRODUCTS } from "../data/earthProducts";
import { getProductEmoji } from "../data/earthProductIcons";

interface EarthProductDropdownProps {
  value: string;
  onChange: (productName: string) => void;
  placeholder?: string;
}

export default function EarthProductDropdown({
  value,
  onChange,
  placeholder = "Επίλεξε προϊόν γης...",
}: EarthProductDropdownProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [...EARTH_PRODUCTS];
    return EARTH_PRODUCTS.filter((p) => p.toLowerCase().includes(q));
  }, [search]);

  const handleSelect = (product: string) => {
    onChange(product);
    setSearch("");
    setOpen(false);
  };

  return (
    <View style={styles.wrapper}>
      <Pressable
        style={[styles.trigger, open && styles.triggerOpen]}
        onPress={() => setOpen((prev) => !prev)}
      >
        <Text style={[styles.triggerText, !value && styles.placeholderText]}>
          {value ? `${getProductEmoji(value)} ${value}` : placeholder}
        </Text>
        <Text style={styles.arrow}>{open ? "▲" : "▼"}</Text>
      </Pressable>

      {open && (
        <View style={styles.menu}>
          <TextInput
            style={styles.searchInput}
            placeholder="Αναζήτηση προϊόντος..."
            value={search}
            onChangeText={setSearch}
            autoFocus
          />

          <ScrollView
            style={styles.list}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {filteredProducts.length === 0 ? (
              <Text style={styles.emptyText}>Δεν βρέθηκε προϊόν.</Text>
            ) : (
              filteredProducts.map((product) => {
                const selected = product === value;
                return (
                  <Pressable
                    key={product}
                    style={[styles.option, selected && styles.optionSelected]}
                    onPress={() => handleSelect(product)}
                  >
                    <Text
                      style={[
                        styles.optionText,
                        selected && styles.optionTextSelected,
                      ]}
                    >
                      {`${getProductEmoji(product)} ${product}`}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      )}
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
    borderColor: "#d1d5db",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: "#ffffff",
  },
  triggerOpen: {
    borderColor: "#15803d",
  },
  triggerText: {
    fontSize: 14,
    color: "#111827",
    fontWeight: "500",
  },
  placeholderText: {
    color: "#6b7280",
    fontWeight: "400",
  },
  arrow: {
    fontSize: 11,
    color: "#4b5563",
  },
  menu: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 10,
    backgroundColor: "#ffffff",
    padding: 8,
    gap: 8,
    elevation: 3,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: "#d1d5db",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    backgroundColor: "#f9fafb",
  },
  list: {
    maxHeight: 190,
  },
  emptyText: {
    padding: 10,
    fontSize: 13,
    color: "#6b7280",
    textAlign: "center",
  },
  option: {
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 8,
  },
  optionSelected: {
    backgroundColor: "#dcfce7",
  },
  optionText: {
    fontSize: 14,
    color: "#111827",
  },
  optionTextSelected: {
    color: "#15803d",
    fontWeight: "700",
  },
});