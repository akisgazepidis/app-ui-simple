import React, { useEffect, useState } from "react";
import {
  FlatList,
  Image,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, TextInput } from "../../components/FixedText";
import { useLanguage } from "../../i18n/LanguageContext";
import {
  addSearch,
  clearSearchHistory,
  loadSearchHistory,
  removeSearch,
} from "../../search/searchHistory";
import { uiTheme } from "../../theme/uiTheme";
import { api } from "../../api/client";
import { loadSavedFarmers } from "./MyFarmersScreen";

type FavoriteFarmer = {
  farmerId: number;
  farmId?: number | null;
  name: string;
  photoUrl: string | null;
};

function initials(name: string, fallback: string): string {
  const letters = name
    .trim()
    .split(/\s+/)
    .map((part) => part[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return letters || fallback;
}

type Props = {
  userId: number;
  onBack: () => void;
  /** Shows the results for this text. */
  onSearch: (query: string) => void;
  onSelectFarmer: (farmerId: number, farmId?: number | null) => void;
};

/** Full-screen search: the box gets the keyboard and recent searches are listed below. */
export default function SearchScreen({ userId, onBack, onSearch, onSelectFarmer }: Props) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const [history, setHistory] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<FavoriteFarmer[]>([]);

  // Saved farmers, with today's photo from the catalog. Farmers no longer in
  // the catalog (account deleted) are left out.
  useEffect(() => {
    let alive = true;
    void (async () => {
      const saved = await loadSavedFarmers(userId);
      if (saved.length === 0) return;
      let catalog: Awaited<ReturnType<typeof api.searchCatalog>> = [];
      try {
        catalog = await api.searchCatalog({});
      } catch {
        // offline: show the saved names without photos
      }
      const byFarmer = new Map(catalog.map((item) => [item.farmer_id, item]));
      const list = saved
        .filter((farmer) => catalog.length === 0 || byFarmer.has(farmer.farmerId))
        .map((farmer) => {
          const item = byFarmer.get(farmer.farmerId);
          return {
            farmerId: farmer.farmerId,
            farmId: farmer.farmId ?? item?.farm_id ?? null,
            name: item?.farmer_name ?? farmer.fullName,
            photoUrl: item?.farmer_avatar_url || item?.farmer_cover_url || farmer.avatarUrl || null,
          };
        });
      if (alive) setFavorites(list);
    })();
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    let alive = true;
    void loadSearchHistory(userId).then((list) => {
      if (alive) setHistory(list);
    });
    return () => {
      alive = false;
    };
  }, [userId]);

  const search = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    Keyboard.dismiss();
    void addSearch(userId, trimmed);
    onSearch(trimmed);
  };

  const remove = async (item: string) => setHistory(await removeSearch(userId, item));
  const clearAll = async () => {
    await clearSearchHistory(userId);
    setHistory([]);
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top + 8 }]}>
      <View style={styles.header}>
        <Pressable onPress={onBack} hitSlop={10} accessibilityRole="button" accessibilityLabel={t("back")}>
          <Ionicons name="chevron-back" size={26} color={uiTheme.colors.primary} />
        </Pressable>
        <View style={styles.searchCard}>
          <TextInput
            style={styles.input}
            placeholder={t("catalogSearchPlaceholder")}
            placeholderTextColor={uiTheme.colors.muted}
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => search(query)}
            returnKeyType="search"
            autoFocus
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          <Pressable
            style={[styles.searchBtn, !query.trim() && styles.searchBtnDisabled]}
            onPress={() => search(query)}
            disabled={!query.trim()}
            accessibilityRole="button"
            accessibilityLabel={t("catalogSearchPlaceholder")}
          >
            <Ionicons name="search" size={19} color="#fff" />
          </Pressable>
        </View>
      </View>

      <FlatList
        data={history}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <>
          {history.length > 0 ? (
            <View style={styles.listHeader}>
              <Text style={styles.listTitle}>{t("recentSearches")}</Text>
              <Pressable onPress={() => void clearAll()} hitSlop={8} accessibilityRole="button">
                <Text style={styles.clearAll}>{t("clearSearchHistory")}</Text>
              </Pressable>
            </View>
          ) : (
            <Text style={styles.empty}>{t("noRecentSearches")}</Text>
          )}
          </>
        }
        ListFooterComponent={
          <>
          {favorites.length > 0 ? (
            <View style={styles.favorites}>
              <Text style={styles.listTitle}>{t("savedFarmers")}</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.favoritesRow}
              >
                {favorites.map((farmer) => (
                  <Pressable
                    key={farmer.farmerId}
                    style={styles.favorite}
                    onPress={() => {
                      Keyboard.dismiss();
                      onSelectFarmer(farmer.farmerId, farmer.farmId);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={farmer.name}
                  >
                    {farmer.photoUrl ? (
                      <Image source={{ uri: farmer.photoUrl }} style={styles.favoritePhoto} />
                    ) : (
                      <View style={[styles.favoritePhoto, styles.favoriteFallback]}>
                        <Text style={styles.favoriteInitials}>
                          {initials(farmer.name, t("farmerInitials"))}
                        </Text>
                      </View>
                    )}
                    <Text style={styles.favoriteName} numberOfLines={2}>
                      {farmer.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          ) : null}
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Pressable
              style={styles.rowMain}
              onPress={() => search(item)}
              accessibilityRole="button"
              accessibilityLabel={item}
            >
              <Ionicons name="time-outline" size={19} color={uiTheme.colors.muted} />
              <Text style={styles.rowText} numberOfLines={1}>
                {item}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => void remove(item)}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={`${t("removeRecentSearch")}: ${item}`}
            >
              <Ionicons name="close" size={19} color={uiTheme.colors.muted} />
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 8,
    paddingRight: 16,
  },
  searchCard: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 6,
    borderRadius: uiTheme.radius.control,
    backgroundColor: uiTheme.colors.surfaceSoft,
  },
  input: {
    flex: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: uiTheme.colors.text,
  },
  searchBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: uiTheme.colors.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBtnDisabled: {
    opacity: 0.5,
  },
  list: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 32,
  },
  favorites: {
    gap: 12,
    marginTop: 26,
  },
  favoritesRow: {
    gap: 14,
    paddingRight: 8,
  },
  favorite: {
    width: 84,
    alignItems: "center",
    gap: 6,
  },
  favoritePhoto: {
    width: 84,
    height: 112,
    borderRadius: 12,
    backgroundColor: uiTheme.colors.primarySoft,
  },
  favoriteFallback: {
    alignItems: "center",
    justifyContent: "center",
  },
  favoriteInitials: {
    fontSize: 17,
    fontWeight: "700",
    color: uiTheme.colors.primary,
  },
  favoriteName: {
    fontSize: 12,
    fontWeight: "600",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  listHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  listTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  clearAll: {
    fontSize: 14,
    fontWeight: "600",
    color: uiTheme.colors.primary,
  },
  empty: {
    fontSize: 14,
    color: uiTheme.colors.muted,
    textAlign: "center",
    marginTop: 24,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: uiTheme.colors.outline,
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
  },
  rowText: {
    flex: 1,
    fontSize: 15,
    color: uiTheme.colors.text,
  },
});
