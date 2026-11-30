import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  chunkUserIds,
  fetchDisplayNames,
  fetchDisplayNameState,
  parseDisplayNameState,
  parseSetDisplayNameResult,
  toUpdateDisplayNameError,
  updateDisplayName,
} from "./displayNames";
import { validateDisplayName } from "./initials";

const sessionClient = (rpc: ReturnType<typeof vi.fn>, signedIn = true) =>
  ({
    rpc,
    auth: {
      getSession: () =>
        Promise.resolve({
          data: { session: signedIn ? { user: { id: "u1" } } : null },
          error: null,
        }),
    },
  }) as unknown as SupabaseClient<Database>;

describe("validateDisplayName (AC-8, mirrors the server)", () => {
  it("treats empty or whitespace input as a clear", () => {
    expect(validateDisplayName("   ")).toEqual({ trimmed: "", error: null });
  });

  it("allows every script", () => {
    for (const name of ["José", "さくら", "Олег", "Negroni Nerd"]) {
      expect(validateDisplayName(name).error).toBeNull();
    }
  });

  it("NFC normalizes before counting", () => {
    const decomposed = "José";
    expect(validateDisplayName(decomposed).trimmed).toBe("José");
  });

  it("rejects zero width, bidi override, and control characters", () => {
    expect(validateDisplayName("Zero​Width").error).toBe("invalid_characters");
    expect(validateDisplayName("Bidi‮Name").error).toBe("invalid_characters");
    expect(validateDisplayName("Tab\tName").error).toBe("invalid_characters");
    expect(validateDisplayName("Bom﻿Name").error).toBe("invalid_characters");
  });

  it("counts code points, not UTF-16 units, against the 50 limit", () => {
    expect(validateDisplayName("a".repeat(50)).error).toBeNull();
    expect(validateDisplayName("a".repeat(51)).error).toBe("too_long");
    expect(validateDisplayName("🍋".repeat(50)).error).toBeNull();
  });
});

describe("toUpdateDisplayNameError", () => {
  it("maps the raised codes", () => {
    expect(toUpdateDisplayNameError({ code: "P0001", message: "invalid_display_name" })).toEqual({
      reason: "invalid_display_name",
      detail: null,
    });
    expect(
      toUpdateDisplayNameError({
        code: "P0001",
        message: "rename_too_soon",
        details: "2026-11-30T10:00:00Z",
      }),
    ).toEqual({ reason: "rename_too_soon", retryAt: "2026-11-30T10:00:00Z" });
    expect(toUpdateDisplayNameError({ code: "P0001", message: "anonymous_not_allowed" })).toEqual({
      reason: "anonymous_not_allowed",
    });
  });

  it("treats anything else as request_failed with its message", () => {
    expect(toUpdateDisplayNameError({ code: "42501", message: "permission denied" })).toEqual({
      reason: "request_failed",
      message: "permission denied",
    });
    expect(toUpdateDisplayNameError({ code: "P0001", message: "something_new" })).toEqual({
      reason: "request_failed",
      message: "something_new",
    });
  });
});

describe("parseSetDisplayNameResult", () => {
  it("reads every status", () => {
    for (const status of ["pending", "cleared", "cancelled", "unchanged"] as const) {
      expect(
        parseSetDisplayNameResult({ status, display_name: "Sam", pending_display_name: null }),
      ).toEqual({ status, displayName: "Sam", pendingDisplayName: null });
    }
  });

  it("rejects a wrong shape", () => {
    expect(parseSetDisplayNameResult(null)).toBeNull();
    expect(parseSetDisplayNameResult({ status: "approved" })).toBeNull();
  });
});

describe("updateDisplayName", () => {
  it("sends the trimmed name and returns the candidate", async () => {
    const rpc = vi.fn(() =>
      Promise.resolve({
        data: { status: "pending", display_name: "Sam", pending_display_name: "Lime Wedge" },
        error: null,
      }),
    );
    expect(await updateDisplayName(sessionClient(rpc), "  Lime Wedge ")).toEqual({
      data: { status: "pending", displayName: "Sam", pendingDisplayName: "Lime Wedge" },
      error: null,
    });
    expect(rpc).toHaveBeenCalledWith("set_display_name", { p_name: "Lime Wedge" });
  });

  it("sends an empty string to clear", async () => {
    const rpc = vi.fn(() =>
      Promise.resolve({
        data: { status: "cleared", display_name: null, pending_display_name: null },
        error: null,
      }),
    );
    await updateDisplayName(sessionClient(rpc), "   ");
    expect(rpc).toHaveBeenCalledWith("set_display_name", { p_name: "" });
  });

  it("stops before the request on an invalid name", async () => {
    const rpc = vi.fn();
    expect(await updateDisplayName(sessionClient(rpc), "a".repeat(51))).toEqual({
      data: null,
      error: { reason: "invalid_display_name", detail: "too_long" },
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns no_session without a session", async () => {
    const rpc = vi.fn();
    expect(await updateDisplayName(sessionClient(rpc, false), "Sam")).toEqual({
      data: null,
      error: { reason: "no_session" },
    });
  });

  it("maps a server refusal", async () => {
    const rpc = vi.fn(() =>
      Promise.resolve({ data: null, error: { code: "P0001", message: "anonymous_not_allowed" } }),
    );
    expect(await updateDisplayName(sessionClient(rpc), "Sam")).toEqual({
      data: null,
      error: { reason: "anonymous_not_allowed" },
    });
  });
});

describe("parseDisplayNameState / fetchDisplayNameState", () => {
  it("reads the owner's state and drops unknown statuses", () => {
    expect(
      parseDisplayNameState({
        display_name: "Sam",
        pending_display_name: "Lime Wedge",
        status: "flagged",
        next_rename_at: null,
      }),
    ).toEqual({
      displayName: "Sam",
      pendingDisplayName: "Lime Wedge",
      status: "flagged",
      nextRenameAt: null,
    });
    expect(parseDisplayNameState({ status: "approved" })?.status).toBeNull();
  });

  it("returns request_failed on error", async () => {
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: { message: "boom" } }));
    expect(await fetchDisplayNameState(sessionClient(rpc))).toEqual({
      data: null,
      error: { reason: "request_failed", message: "boom" },
    });
  });
});

describe("chunkUserIds", () => {
  it("dedupes and splits into chunks of 200", () => {
    const ids = Array.from({ length: 401 }, (_, index) => `u${index}`);
    const chunks = chunkUserIds([...ids, "u0"]);
    expect(chunks.map((chunk) => chunk.length)).toEqual([200, 200, 1]);
  });

  it("returns no chunks for no ids", () => {
    expect(chunkUserIds([])).toEqual([]);
  });
});

describe("fetchDisplayNames", () => {
  it("merges every chunk's approved names", async () => {
    const rpc = vi.fn((_name: string, args: { p_user_ids: string[] }) =>
      Promise.resolve({
        data: args.p_user_ids
          .filter((id) => id === "u1" || id === "u250")
          .map((id) => ({ user_id: id, display_name: `Name ${id}` })),
        error: null,
      }),
    );
    const ids = Array.from({ length: 300 }, (_, index) => `u${index}`);
    const names = await fetchDisplayNames(sessionClient(rpc), ids);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect([...names]).toEqual([
      ["u1", "Name u1"],
      ["u250", "Name u250"],
    ]);
  });

  it("makes no request for no ids", async () => {
    const rpc = vi.fn();
    expect((await fetchDisplayNames(sessionClient(rpc), [])).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns an empty map when any chunk fails, so everyone shows the fallback", async () => {
    const rpc = vi.fn(() => Promise.resolve({ data: null, error: { message: "boom" } }));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await fetchDisplayNames(sessionClient(rpc), ["u1"])).size).toBe(0);
  });
});
