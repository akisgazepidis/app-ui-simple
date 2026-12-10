import AsyncStorage from "@react-native-async-storage/async-storage";

/** Recent searches, kept only on this phone, per user (newest first). */
const MAX = 10;
const key = (userId: number) => `searchHistory:${userId}`;

export async function loadSearchHistory(userId: number): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(key(userId));
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

async function save(userId: number, list: string[]): Promise<string[]> {
  await AsyncStorage.setItem(key(userId), JSON.stringify(list)).catch(() => {});
  return list;
}

const same = (a: string, b: string) => a.toLocaleLowerCase("el") === b.toLocaleLowerCase("el");

/** Puts the search first; the same text typed again is not listed twice. */
export async function addSearch(userId: number, query: string): Promise<string[]> {
  const text = query.trim().replace(/\s+/g, " ");
  const list = await loadSearchHistory(userId);
  if (!text) return list;
  return save(userId, [text, ...list.filter((item) => !same(item, text))].slice(0, MAX));
}

export async function removeSearch(userId: number, query: string): Promise<string[]> {
  const list = await loadSearchHistory(userId);
  return save(userId, list.filter((item) => item !== query));
}

export async function clearSearchHistory(userId: number): Promise<void> {
  await AsyncStorage.removeItem(key(userId)).catch(() => {});
}
