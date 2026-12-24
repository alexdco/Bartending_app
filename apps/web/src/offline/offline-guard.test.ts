import { describe, expect, it, vi } from "vitest";
import { isOfflineError, OFFLINE_ERROR_MESSAGE, offlineGuarded, whenOnline } from "./offline-guard";

describe("whenOnline (spec 0086 AC-10)", () => {
  it("runs the write while online", async () => {
    const write = vi.fn(async () => "saved");
    await expect(whenOnline(write, () => true)).resolves.toBe("saved");
    expect(write).toHaveBeenCalledOnce();
  });

  it("refuses offline with the offline error and never starts the write", async () => {
    const write = vi.fn(async () => "saved");
    const result = whenOnline(write, () => false);
    await expect(result).rejects.toThrow(OFFLINE_ERROR_MESSAGE);
    await result.catch((error: unknown) => expect(isOfflineError(error)).toBe(true));
    expect(write).not.toHaveBeenCalled();
  });

  it("does not mistake another error for the offline error", () => {
    expect(isOfflineError(new Error("offline"))).toBe(false);
    expect(isOfflineError("offline")).toBe(false);
  });

  it("runs guarded mutations in TanStack's always mode, so nothing is paused and queued", () => {
    expect(offlineGuarded.networkMode).toBe("always");
  });
});
