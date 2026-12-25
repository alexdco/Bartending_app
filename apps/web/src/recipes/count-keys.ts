import type { CountedUnit } from "@bartendingapp/shared";

/**
 * The batch message that writes a count with its plural word, per counted
 * unit (spec 0054, spec 0092 AC-8). One map for the batch panel, the party
 * plan, the shopping list, and swap text, so they all read the same words.
 * A plain count ("each") is the number alone and has no key.
 */
export const COUNT_KEYS = {
  dash: "countDash",
  splash: "countSplash",
  drop: "countDrop",
  slice: "countSlice",
  wedge: "countWedge",
  twist: "countTwist",
  sprig: "countSprig",
  wheel: "countWheel",
} as const satisfies Record<Exclude<CountedUnit, "each">, string>;
