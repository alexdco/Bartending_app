import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  GUIDED_RESUME_KEY_PREFIX,
  guidedResumeEntry,
  readGuidedResume,
  type GuidedResume,
} from "@bartendingapp/shared";

// Spec 0103 AC-12 on mobile: guided progress lives in AsyncStorage, on the
// device only. Every call swallows storage errors: resume is a convenience,
// never a failure.

/** The entry under `key`, or null. A stale or corrupt value is deleted as it is read. */
export async function loadGuidedResume(
  key: string,
  now: Date = new Date(),
): Promise<GuidedResume | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const entry = readGuidedResume(raw, now);
    if (raw !== null && (entry === null || entry.key !== key)) {
      await AsyncStorage.removeItem(key);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

export async function saveGuidedResume(
  input: Omit<GuidedResume, "savedAt">,
  now: Date = new Date(),
): Promise<void> {
  try {
    await AsyncStorage.setItem(input.key, JSON.stringify(guidedResumeEntry(input, now)));
  } catch {
    // Ignored: see above.
  }
}

export async function clearGuidedResume(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(key);
  } catch {
    // Ignored: see above.
  }
}

/** On app start, deletes every guided entry older than 2 hours, or unreadable (AC-12). */
export async function sweepGuidedResume(now: Date = new Date()): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) =>
      key.startsWith(GUIDED_RESUME_KEY_PREFIX),
    );
    if (keys.length === 0) return;
    const pairs = await AsyncStorage.multiGet(keys);
    const stale = pairs
      .filter(([key, raw]) => readGuidedResume(raw, now)?.key !== key)
      .map(([key]) => key);
    if (stale.length > 0) await AsyncStorage.multiRemove(stale);
  } catch {
    // Ignored: see above.
  }
}
