import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Anthropic from "@anthropic-ai/sdk";
import type { Database } from "./database.types";
import { classifyMethodAndAliases, methodColumnsUpdate } from "./methodAndAliasClassification";

describe("methodColumnsUpdate (spec 0054 AC-8, spec 0090 AC-4)", () => {
  it("never changes an admin pick, including a No method mark", () => {
    expect(methodColumnsUpdate("admin", "shake")).toEqual({});
    expect(methodColumnsUpdate("admin", null)).toEqual({});
  });

  it("writes a classified method with source classifier, and null as both null", () => {
    expect(methodColumnsUpdate(null, "stir")).toEqual({
      method: "stir",
      method_source: "classifier",
    });
    expect(methodColumnsUpdate("classifier", null)).toEqual({ method: null, method_source: null });
  });
});

describe("classifyMethodAndAliases options (spec 0090 AC-5)", () => {
  it("stops before any call when --all and --null-only are both set", async () => {
    const from = vi.fn();
    const supabase = { from } as unknown as SupabaseClient<Database>;
    const anthropic = {} as Anthropic;

    await expect(
      classifyMethodAndAliases(supabase, anthropic, { reprocessAll: true, nullOnly: true }),
    ).rejects.toThrow("--all and --null-only");
    expect(from).not.toHaveBeenCalled();
  });
});
