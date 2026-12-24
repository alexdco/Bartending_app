import { describe, expect, it } from "vitest";
import {
  INITIAL_OFFLINE_STATE,
  isFallbackStatusMessage,
  isOffline,
  isServedFallbackMessage,
  nextOfflineState,
  type OfflineEvent,
} from "./offline-status";

const run = (events: readonly OfflineEvent[]) =>
  events.reduce(nextOfflineState, INITIAL_OFFLINE_STATE);

describe("offline state (spec 0086 AC-9)", () => {
  it("starts online", () => {
    expect(isOffline(INITIAL_OFFLINE_STATE)).toBe(false);
  });

  it("is offline when the browser says so", () => {
    expect(isOffline(run(["offline"]))).toBe(true);
  });

  it("is offline when the page was served from a saved copy, even with the browser online", () => {
    expect(isOffline(run(["served-fallback"]))).toBe(true);
  });

  it("clears both the browser flag and the fallback flag on the online event", () => {
    expect(isOffline(run(["offline", "served-fallback", "online"]))).toBe(false);
  });

  it("keeps the fallback flag when the browser goes offline and stays offline", () => {
    expect(run(["served-fallback", "offline"])).toEqual({
      browserOnline: false,
      servedFallback: true,
    });
  });
});

describe("worker messages", () => {
  it("recognizes the served-fallback reply", () => {
    expect(isServedFallbackMessage({ type: "served-fallback" })).toBe(true);
    expect(isServedFallbackMessage({ type: "warm" })).toBe(false);
    expect(isServedFallbackMessage(null)).toBe(false);
    expect(isServedFallbackMessage("served-fallback")).toBe(false);
  });

  it("recognizes the page's fallback-status question", () => {
    expect(isFallbackStatusMessage({ type: "fallback-status" })).toBe(true);
    expect(isFallbackStatusMessage({ type: "served-fallback" })).toBe(false);
  });
});
