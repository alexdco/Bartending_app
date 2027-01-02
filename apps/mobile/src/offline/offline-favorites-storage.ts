// Spec 0114: the `offlineFavorites:<userId>` AsyncStorage entry, the favorite
// IDs the keep set covers and when the last prefetch run finished (AC-5).
// Removed for the previous user on a sign out or user change (AC-13).
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  offlineFavoritesKey,
  parseOfflineFavorites,
  type OfflineFavorites,
} from "@bartendingapp/shared";

/** The stored entry, or null when it is missing, malformed, or unreadable. */
export async function readOfflineFavorites(userId: string): Promise<OfflineFavorites | null> {
  try {
    return parseOfflineFavorites(await AsyncStorage.getItem(offlineFavoritesKey(userId)));
  } catch {
    return null;
  }
}

export function writeOfflineFavorites(userId: string, value: OfflineFavorites): Promise<void> {
  return AsyncStorage.setItem(offlineFavoritesKey(userId), JSON.stringify(value));
}

export function removeOfflineFavorites(userId: string): Promise<void> {
  return AsyncStorage.removeItem(offlineFavoritesKey(userId)).catch(() => undefined);
}
