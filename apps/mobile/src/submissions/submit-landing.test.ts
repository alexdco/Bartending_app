import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { MY_RECIPES_ROUTE_NAME, submitLanding } from "./submit-landing";

// Spec 0104 AC-8: a saved new recipe never stacks a second My Recipes on the
// one it was opened from, and otherwise shows My Recipes over where you were.
describe("submitLanding", () => {
  it("just closes when My Recipes is right beneath the modal", () => {
    expect(submitLanding("my-recipes/index")).toBe("back");
  });

  it("opens My Recipes when another screen is beneath", () => {
    expect(submitLanding("(tabs)")).toBe("back-then-my-recipes");
    expect(submitLanding("recipe-versions/[id]")).toBe("back-then-my-recipes");
  });

  it("opens My Recipes when nothing is beneath", () => {
    expect(submitLanding(undefined)).toBe("back-then-my-recipes");
  });

  it("names the route My Recipes really has: an index with no layout of its own", () => {
    const dir = fileURLToPath(new URL("../app/my-recipes/", import.meta.url));
    const files = readdirSync(dir);
    expect(files).toContain("index.tsx");
    expect(files.some((file) => file.startsWith("_layout"))).toBe(false);
    expect(MY_RECIPES_ROUTE_NAME).toBe("my-recipes/index");
  });
});
