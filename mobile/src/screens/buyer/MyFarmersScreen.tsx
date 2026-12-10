import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  View,
  Image,
} from "react-native";
import { Text } from "../../components/FixedText";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useLanguage } from "../../i18n/LanguageContext";
import { uiTheme } from "../../theme/uiTheme";

export interface SavedFarmer {
  farmerId: number;
  fullName: string;
  region?: string | null;
  farmId?: number | null;
  avatarUrl?: string | null;
}

interface MyFarmersScreenProps {
  userId: number;
  onSelectFarmer: (farmerId: number, farmId?: number | null) => void;
}

const getStorageKey = (userId: number) => `saved_farmers_buyer_${userId}`;

export async function toggleSavedFarmer(
  userId: number,
  farmer: SavedFarmer
): Promise<boolean> {
  const key = getStorageKey(userId);
  const raw = await AsyncStorage.getItem(key);
  const list: SavedFarmer[] = raw ? JSON.parse(raw) : [];
  const exists = list.some((item) => item.farmerId === farmer.farmerId);

  const next = exists
    ? list.filter((item) => item.farmerId !== farmer.farmerId)
    : [farmer, ...list];

  await AsyncStorage.setItem(key, JSON.stringify(next));
  return !exists;
}

/** The user's saved (favorite) farmers, newest first. */
export async function loadSavedFarmers(userId: number): Promise<SavedFarmer[]> {
  try {
    const raw = await AsyncStorage.getItem(getStorageKey(userId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export async function isFarmerSaved(
  userId: number,
  farmerId: number
): Promise<boolean> {
  const raw = await AsyncStorage.getItem(getStorageKey(userId));
  const list: SavedFarmer[] = raw ? JSON.parse(raw) : [];
  return list.some((item) => item.farmerId === farmerId);
}

export default function MyFarmersScreen({
  userId,
  onSelectFarmer,
}: MyFarmersScreenProps) {
  const { t } = useLanguage();
  const [farmers, setFarmers] = useState<SavedFarmer[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFarmers = useCallback(async () => {
    setLoading(true);
    try {
      const raw = await AsyncStorage.getItem(getStorageKey(userId));
      setFarmers(raw ? JSON.parse(raw) : []);
    } catch (err: any) {
      Alert.alert(t("error"), err?.message || t("farmersLoadFailed"));
    } finally {
      setLoading(false);
    }
  }, [userId, t]);

  useEffect(() => {
    void loadFarmers();
  }, [loadFarmers]);

  useFocusEffect(
    useCallback(() => {
      void loadFarmers();
    }, [loadFarmers])
  );

  const handleRemove = async (farmerId: number) => {
    const next = farmers.filter((farmer) => farmer.farmerId !== farmerId);
    setFarmers(next);
    await AsyncStorage.setItem(getStorageKey(userId), JSON.stringify(next));
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#15803d" />
      </View>
    );
  }

  return (
    <View style={styles.container}>

      <FlatList
        data={farmers}
        keyExtractor={(item) => String(item.farmerId)}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={36} color="#9ca3af" />
            <Text style={styles.emptyTitle}>
              {t("noSavedFarmersTitle")}
            </Text>
            <Text style={styles.emptySub}>
              {t("noSavedFarmersBody")}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => onSelectFarmer(item.farmerId, item.farmId)}
          >
            {item.avatarUrl ? (
              <Image source={{ uri: item.avatarUrl }} style={styles.avatar} />
            ) : (
              <View style={styles.avatarFallback}>
                <Ionicons name="person-outline" size={22} color="#15803d" />
              </View>
            )}
            <View style={styles.info}>
              <Text style={styles.name}>{item.fullName}</Text>
              {item.region ? (
                <Text style={styles.region}>{item.region}</Text>
              ) : null}
            </View>

            <Pressable
              onPress={() => void handleRemove(item.farmerId)}
              hitSlop={8}
              accessibilityLabel={t("removeSavedFarmer")}
            >
              <Ionicons name="heart" size={22} color="#dc2626" />
            </Pressable>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: uiTheme.colors.background,
    paddingTop: 16,
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 10,
    flexGrow: 1,
  },
  card: {
    backgroundColor: uiTheme.colors.surfaceSoft,
    borderRadius: uiTheme.radius.card,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  info: {
    gap: 3,
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
  },
  region: {
    fontSize: 13,
    color: uiTheme.colors.muted,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: uiTheme.colors.background,
  },
  emptyBox: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "700",
    color: uiTheme.colors.text,
    textAlign: "center",
  },
  emptySub: {
    fontSize: 13,
    color: uiTheme.colors.muted,
    textAlign: "center",
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: uiTheme.colors.primarySoft,
    alignItems: "center",
    justifyContent: "center",
  },
});