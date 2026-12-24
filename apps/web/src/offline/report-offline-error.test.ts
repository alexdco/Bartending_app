import { describe, expect, it, vi } from "vitest";
import {
  createOfflineReporter,
  createReportedStore,
  OFFLINE_ERROR_TAG,
} from "./report-offline-error";

const memoryStorage = (): Storage => {
  const values = new Map<string, string>();
  return {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  };
};

const throwingStorage = (): Storage => ({
  ...memoryStorage(),
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
});

describe("reportOfflineError (spec 0086 AC-18)", () => {
  it("reports each kind once, tagged offline", () => {
    const sink = vi.fn();
    const report = createOfflineReporter(createReportedStore(memoryStorage()), sink);
    report("persist-write", new Error("quota"));
    report("persist-write", new Error("quota again"));
    report("sw-register", new Error("blocked"));
    expect(sink).toHaveBeenCalledTimes(2);
    expect(sink).toHaveBeenNthCalledWith(1, OFFLINE_ERROR_TAG, "persist-write", expect.any(Error));
    expect(sink).toHaveBeenNthCalledWith(2, OFFLINE_ERROR_TAG, "sw-register", expect.any(Error));
  });

  it("remembers a report across page loads in the same session", () => {
    const storage = memoryStorage();
    const sink = vi.fn();
    createOfflineReporter(createReportedStore(storage), sink)("sw-register", "first load");
    createOfflineReporter(createReportedStore(storage), sink)("sw-register", "second load");
    expect(sink).toHaveBeenCalledOnce();
  });

  it("still reports once per page load when storage is blocked", () => {
    const sink = vi.fn();
    const report = createOfflineReporter(createReportedStore(throwingStorage()), sink);
    report("persist-write", "a");
    report("persist-write", "b");
    expect(sink).toHaveBeenCalledOnce();
  });

  it("works with no storage at all", () => {
    const sink = vi.fn();
    const report = createOfflineReporter(createReportedStore(null), sink);
    report("persist-write", "a");
    report("persist-write", "b");
    expect(sink).toHaveBeenCalledOnce();
  });
});
