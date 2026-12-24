import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { COUNTED_UNITS, SUPPORTED_LOCALES } from "@bartendingapp/shared";
import { COUNT_KEYS } from "./count-keys";

// Spec 0092 AC-8: every counted unit but "each" has a plural count message,
// and every locale file holds it, so no unit ever renders a raw key.

const batchMessages = (locale: string): Readonly<Record<string, string>> =>
  JSON.parse(readFileSync(join(__dirname, "../../messages", `${locale}.json`), "utf8")).batch;

const wordUnits = COUNTED_UNITS.filter((unit) => unit !== "each");

describe("count keys (spec 0092 AC-8)", () => {
  it("maps every counted unit except each to a message", () => {
    expect(Object.keys(COUNT_KEYS).sort()).toEqual([...wordUnits].sort());
  });

  it.each(SUPPORTED_LOCALES)("%s.json has every count message", (locale) => {
    const messages = batchMessages(locale);
    const missing = wordUnits.filter((unit) => typeof messages[COUNT_KEYS[unit]] !== "string");
    expect(missing).toEqual([]);
  });
});
