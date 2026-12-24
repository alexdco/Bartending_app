import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GLASS_MAP } from "./catalogNames";
import {
  GLASS_FAMILY_BY_GLASS,
  UNSET_USER_GEAR,
  allowedMethods,
  gearKey,
  glassFamilyOf,
  isGearFilterOn,
  isGearSet,
  missingToolsFromRow,
  ownsTool,
  requiredToolOf,
  toggleGearItem,
  userGearFromRow,
  GEAR_TOOLS,
} from "./gear";

const MIGRATION = fileURLToPath(
  new URL("../../../supabase/migrations/20261201120000_gear_search.sql", import.meta.url),
);

/** The `when '<glass>' then '<family>'` pairs of public.glass_family_of. */
function sqlGlassFamilies(): ReadonlyMap<string, string> {
  const sql = readFileSync(MIGRATION, "utf8");
  const start = sql.indexOf("create function public.glass_family_of");
  const body = sql.slice(start, sql.indexOf("$$;", start));
  return new Map(
    [...body.matchAll(/when '([^']+)' then '([a-z]+)'/g)].map((m) => [
      m[1] as string,
      m[2] as string,
    ]),
  );
}

describe("glass families", () => {
  it("covers every canonical glass name plus Tiki mug", () => {
    const canonical = new Set([...Object.values(GLASS_MAP), "Tiki mug"]);
    for (const glass of canonical) {
      expect(GLASS_FAMILY_BY_GLASS, glass).toHaveProperty([glass]);
    }
  });

  it("matches the SQL glass_family_of map exactly", () => {
    const sql = sqlGlassFamilies();
    const ts = new Map(
      Object.entries(GLASS_FAMILY_BY_GLASS)
        .filter((entry): entry is [string, NonNullable<(typeof entry)[1]>] => entry[1] !== null)
        .map(([glass, family]) => [glass.toLowerCase(), family]),
    );
    expect(sql.size).toBeGreaterThan(0);
    expect(Object.fromEntries(sql)).toEqual(Object.fromEntries(ts));
  });

  it("is case and space insensitive, null for no family or unknown", () => {
    expect(glassFamilyOf("HIGHBALL GLASS ")).toBe("tall");
    expect(glassFamilyOf("Punch bowl")).toBeNull();
    expect(glassFamilyOf("Mystery vessel")).toBeNull();
    expect(glassFamilyOf(null)).toBeNull();
  });
});

describe("tools", () => {
  it("maps methods to tools", () => {
    expect(requiredToolOf("shake")).toBe("shaker");
    expect(requiredToolOf("stir")).toBe("mixing_glass");
    expect(requiredToolOf("blend")).toBe("blender");
    expect(requiredToolOf("build")).toBeNull();
    expect(requiredToolOf("layer")).toBeNull();
    expect(requiredToolOf(null)).toBeNull();
  });

  it("treats null tools as owning everything and a shaker as a mixing glass", () => {
    expect(ownsTool("blender", null)).toBe(true);
    expect(ownsTool("mixing_glass", ["shaker"])).toBe(true);
    expect(ownsTool("shaker", ["mixing_glass"])).toBe(false);
    expect(ownsTool("shaker", [])).toBe(false);
  });

  it("lists the five tools in My gear order (spec 0094 AC-5)", () => {
    expect(GEAR_TOOLS).toEqual(["shaker", "mixing_glass", "blender", "strainer", "muddler"]);
  });

  it("owns a strainer or muddler only when null or listed; nothing substitutes (spec 0094 AC-5)", () => {
    expect(ownsTool("strainer", null)).toBe(true);
    expect(ownsTool("muddler", null)).toBe(true);
    expect(ownsTool("strainer", ["strainer"])).toBe(true);
    expect(ownsTool("muddler", ["muddler"])).toBe(true);
    expect(ownsTool("strainer", ["shaker", "mixing_glass", "blender", "muddler"])).toBe(false);
    expect(ownsTool("muddler", ["shaker", "mixing_glass", "blender", "strainer"])).toBe(false);
    expect(ownsTool("mixing_glass", ["shaker", "strainer"])).toBe(true);
  });

  it("keeps allowed methods independent of the strainer and muddler (spec 0094 AC-5)", () => {
    expect(allowedMethods(["strainer", "muddler"])).toEqual(["build", "layer"]);
  });
});

describe("missingToolsFromRow (spec 0094 AC-7)", () => {
  it("reads missing_tools in the function's order", () => {
    expect(missingToolsFromRow({ missing_tools: ["shaker", "strainer", "muddler"] })).toEqual([
      "shaker",
      "strainer",
      "muddler",
    ]);
  });

  it("is null when nothing is missing or gear is off", () => {
    expect(missingToolsFromRow({ missing_tools: null })).toBeNull();
    expect(missingToolsFromRow({ missing_tools: [] })).toBeNull();
    expect(missingToolsFromRow({})).toBeNull();
  });

  it("falls back to the old missing_tool column while it is still live", () => {
    expect(missingToolsFromRow({ missing_tool: "blender" })).toEqual(["blender"]);
    expect(missingToolsFromRow({ missing_tool: null })).toBeNull();
  });

  it("drops unknown keys", () => {
    expect(missingToolsFromRow({ missing_tools: ["spoon", "muddler"] })).toEqual(["muddler"]);
  });

  it("lists allowed methods", () => {
    expect(allowedMethods(null)).toEqual(["shake", "stir", "build", "blend", "layer"]);
    expect(allowedMethods([])).toEqual(["build", "layer"]);
    expect(allowedMethods(["shaker"])).toEqual(["shake", "stir", "build", "layer"]);
    expect(allowedMethods(["mixing_glass"])).toEqual(["stir", "build", "layer"]);
  });
});

describe("gear state", () => {
  it("starts a null group with the ticked item and keeps canonical order", () => {
    expect(toggleGearItem(null, "blender", true, GEAR_TOOLS)).toEqual(["blender"]);
    expect(toggleGearItem(["blender"], "shaker", true, GEAR_TOOLS)).toEqual(["shaker", "blender"]);
  });

  it("leaves an empty group, never null, when the last item is unticked", () => {
    expect(toggleGearItem(["shaker"], "shaker", false, GEAR_TOOLS)).toEqual([]);
  });

  it("is set when either group is not null", () => {
    expect(isGearSet(undefined)).toBe(false);
    expect(isGearSet(UNSET_USER_GEAR)).toBe(false);
    expect(isGearSet({ ...UNSET_USER_GEAR, tools: [] })).toBe(true);
    expect(isGearSet({ ...UNSET_USER_GEAR, glassFamilies: ["mug"] })).toBe(true);
  });

  it("filters only with the toggle on and tools set (AC-7, AC-8)", () => {
    expect(isGearFilterOn(undefined)).toBe(false);
    expect(isGearFilterOn({ ...UNSET_USER_GEAR, onlyMyGear: true })).toBe(false);
    expect(isGearFilterOn({ ...UNSET_USER_GEAR, tools: [] })).toBe(false);
    expect(isGearFilterOn({ ...UNSET_USER_GEAR, tools: [], onlyMyGear: true })).toBe(true);
  });

  it("keys lists by updated_at only when gear is set", () => {
    expect(gearKey(undefined)).toBe("off");
    expect(gearKey({ ...UNSET_USER_GEAR, updatedAt: "2026-12-01T00:00:00Z" })).toBe("off");
    expect(gearKey({ ...UNSET_USER_GEAR, tools: [], updatedAt: "2026-12-01T00:00:00Z" })).toBe(
      "2026-12-01T00:00:00Z",
    );
  });

  it("maps a row, dropping unknown keys", () => {
    expect(
      userGearFromRow({
        user_id: "u",
        tools: ["shaker", "spoon"],
        glass_families: null,
        only_my_gear: true,
        updated_at: "t",
      }),
    ).toEqual({ tools: ["shaker"], glassFamilies: null, onlyMyGear: true, updatedAt: "t" });
  });
});
