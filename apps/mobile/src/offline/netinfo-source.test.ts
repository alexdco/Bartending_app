import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: vi.fn() } }));

const { isOnlineReading } = await import("./netinfo-source");

describe("isOnlineReading (spec 0114 AC-6)", () => {
  it("is offline with no connection, or a connection with no internet behind it", () => {
    expect(isOnlineReading({ isConnected: false, isInternetReachable: null })).toBe(false);
    expect(isOnlineReading({ isConnected: true, isInternetReachable: false })).toBe(false);
  });

  it("counts an unknown reachability as online", () => {
    expect(isOnlineReading({ isConnected: true, isInternetReachable: null })).toBe(true);
    expect(isOnlineReading({ isConnected: null, isInternetReachable: null })).toBe(true);
  });
});
