import AsyncStorage from "@react-native-async-storage/async-storage";
import { appendRecentlyViewed, RECENTLY_VIEWED_CAP } from "@bartendingapp/shared";
import { addKeepSetRecentId, setKeepSetRecentIds } from "@/offline/keep-set";

const STORAGE_KEY = "recentlyViewedRecipeIds";

export async function getRecentlyViewedRecipeIds(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export async function recordRecentlyViewedRecipe(id: string): Promise<string[]> {
  // Spec 0114 AC-4: the offline keep set learns the ID before any await, so
  // the next cache write already saves this recipe's detail.
  addKeepSetRecentId(id);
  const existing = await getRecentlyViewedRecipeIds();
  const updated = appendRecentlyViewed(existing, id, RECENTLY_VIEWED_CAP);

  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // AsyncStorage may fail (quota, disabled); recently viewed tracking is best effort.
  }
  setKeepSetRecentIds(updated);

  return updated;
}
