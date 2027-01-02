import { onlineManager } from "@tanstack/react-query";
import { isOfflineError } from "@bartendingapp/shared";
import { afterEach, describe, expect, it, vi } from "vitest";

import { isOnlineNow, onlineOnly } from "./online-status";

// Spec 0114 AC-6, AC-9: the app's one online signal, and the guard at the
// start of every recipe screen mutation.
afterEach(() => onlineManager.setOnline(true));

describe("isOnlineNow (spec 0114 AC-6)", () => {
  it("follows onlineManager", () => {
    onlineManager.setOnline(false);
    expect(isOnlineNow()).toBe(false);
    onlineManager.setOnline(true);
    expect(isOnlineNow()).toBe(true);
  });
});

describe("onlineOnly (spec 0114 AC-9)", () => {
  it("runs the mutation while online and returns its result", async () => {
    const run = vi.fn().mockResolvedValue("saved");

    await expect(onlineOnly(run)).resolves.toBe("saved");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("refuses offline with the shared offline error, without running anything", async () => {
    onlineManager.setOnline(false);
    const run = vi.fn().mockResolvedValue("saved");

    const result = onlineOnly(run);

    await expect(result).rejects.toSatisfy(isOfflineError);
    expect(run).not.toHaveBeenCalled();
  });

  it("passes through a failure from the mutation itself while online", async () => {
    const run = vi.fn().mockRejectedValue(new Error("server said no"));

    await expect(onlineOnly(run)).rejects.toThrow("server said no");
  });
});
