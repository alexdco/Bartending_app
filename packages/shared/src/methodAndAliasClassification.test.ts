import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type Anthropic from "@anthropic-ai/sdk";
import type { Database } from "./database.types";
import {
  classifyMethodAndAliases,
  extraToolsColumnsUpdate,
  methodColumnsUpdate,
} from "./methodAndAliasClassification";

describe("extraToolsColumnsUpdate (spec 0094 AC-2)", () => {
  // The gold set: the booleans the prompt's definitions give each drink, and
  // the extra_tools they must store.
  const gold = [
    { drink: "Caipirinha, dumped unstrained", strainer: false, muddler: true, tools: ["muddler"] },
    { drink: "Mojito", strainer: false, muddler: true, tools: ["muddler"] },
    { drink: "Whiskey Sour", strainer: true, muddler: false, tools: ["strainer"] },
    { drink: "Highball", strainer: false, muddler: false, tools: [] },
  ] as const;

  it.each(gold)("$drink stores $tools with source classifier", ({ strainer, muddler, tools }) => {
    expect(extraToolsColumnsUpdate(null, strainer, muddler)).toEqual({
      extra_tools: tools,
      extra_tools_source: "classifier",
    });
  });

  it("stores both in the fixed order strainer, muddler", () => {
    expect(extraToolsColumnsUpdate("classifier", true, true)).toEqual({
      extra_tools: ["strainer", "muddler"],
      extra_tools_source: "classifier",
    });
  });

  it("never changes an admin value", () => {
    expect(extraToolsColumnsUpdate("admin", true, true)).toEqual({});
    expect(extraToolsColumnsUpdate("admin", false, false)).toEqual({});
  });

  it("writes nothing when an answer is missing or not a boolean", () => {
    expect(extraToolsColumnsUpdate(null, undefined, false)).toEqual({});
    expect(extraToolsColumnsUpdate(null, true, "yes")).toEqual({});
    expect(extraToolsColumnsUpdate("classifier", null, null)).toEqual({});
  });
});

describe("classifyMethodAndAliases --extra-tools-only (spec 0094 AC-3)", () => {
  it.each([
    { reprocessAll: true, nullOnly: false },
    { reprocessAll: false, nullOnly: true },
  ])("stops before any call when combined with $reprocessAll/$nullOnly", async (flags) => {
    const from = vi.fn();
    const supabase = { from } as unknown as SupabaseClient<Database>;
    const anthropic = {} as Anthropic;

    await expect(
      classifyMethodAndAliases(supabase, anthropic, { ...flags, extraToolsOnly: true }),
    ).rejects.toThrow("--extra-tools-only can't be used with --all or --null-only");
    expect(from).not.toHaveBeenCalled();
  });
});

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
