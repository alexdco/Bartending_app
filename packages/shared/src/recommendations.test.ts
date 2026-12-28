import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "./database.types";
import {
  fetchRecipeRecommendations,
  hasNoRealRecommendations,
  type RecommendedRecipe,
} from "./recommendations";

// Spec 0038 AC-4: home shows "Classics to start with" when recommend_recipes
// has nothing real to offer, including the A to Z fallback page it returns to
// a guest with no signals.

const recipe = (id: string, isFallback: boolean): RecommendedRecipe => ({
  id,
  name: id,
  baseName: id,
  imageUrl: null,
  alcoholicStatus: "Alcoholic",
  score: isFallback ? 0 : 0.5,
  isFallback,
});

const rpcClient = (rows: readonly Record<string, unknown>[]) =>
  ({
    rpc: vi.fn(async () => ({ data: rows, error: null })),
  }) as unknown as SupabaseClient<Database>;

const row = (id: string, extra: Record<string, unknown>) => ({
  id,
  name: id,
  image_url: "",
  alcoholic_status: "Alcoholic",
  score: 0,
  base_name: id,
  ...extra,
});

describe("hasNoRealRecommendations", () => {
  it("is true for an empty list", () => {
    expect(hasNoRealRecommendations([])).toBe(true);
  });

  it("is true when every row is the A to Z fallback", () => {
    expect(hasNoRealRecommendations([recipe("a", true), recipe("b", true)])).toBe(true);
  });

  it("is false when any row is a real recommendation", () => {
    expect(hasNoRealRecommendations([recipe("a", false)])).toBe(false);
  });
});

describe("fetchRecipeRecommendations", () => {
  it("maps is_fallback onto isFallback", async () => {
    const result = await fetchRecipeRecommendations(
      rpcClient([row("a", { is_fallback: true }), row("b", { is_fallback: false })]),
    );

    expect(result.map((r) => r.isFallback)).toEqual([true, false]);
  });

  it("reads a row without the column as a real recommendation", async () => {
    const result = await fetchRecipeRecommendations(rpcClient([row("a", {})]));

    expect(result[0]?.isFallback).toBe(false);
    expect(hasNoRealRecommendations(result)).toBe(false);
  });
});
