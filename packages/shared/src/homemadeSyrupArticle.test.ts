import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  SYRUP_KINDS,
  SYRUP_STORAGE_ARTICLE,
  type SyrupKind,
  type SyrupVariant,
} from "./homemadeSyrup";

// Spec 0098 AC-7: the Learn article's "How long each keeps" list and
// SYRUP_KINDS can't drift apart unnoticed. Change one, and this fails until
// you change the other.

const MIGRATION = fileURLToPath(
  new URL("../../../supabase/migrations/20261219140000_learn_syrup_storage.sql", import.meta.url),
);

/** Days, rounded into the article's words (AC-7's fixed mapping). */
const PHRASE_FOR_DAYS: Readonly<Record<number, string>> = {
  7: "about a week",
  14: "about two weeks",
  28: "about four weeks",
  30: "about a month",
  180: "up to about six months",
};

/** Each list label, and the kind and type it describes, in the article's order. */
const LIST: readonly (readonly [string, SyrupKind, SyrupVariant])[] = [
  ["Simple syrup (1:1)", "simple", "standard"],
  ["Rich simple syrup (2:1)", "simple", "rich"],
  ["Grenadine", "grenadine", "standard"],
  ["Honey syrup (1:1)", "honey", "standard"],
  ["Rich honey syrup (2:1 or 3:1)", "honey", "rich"],
  ["Orgeat", "orgeat", "standard"],
  ["Infused or flavored syrups", "flavored", "standard"],
  ["Shrubs", "shrub", "standard"],
];

const sql = readFileSync(MIGRATION, "utf8").replace(/\r/g, "");
const body = /\$learn\$([\s\S]*?)\$learn\$/.exec(sql)?.[1] ?? "";

/** The "How long each keeps" list as label, phrase pairs. */
const listed = (): (readonly [string, string])[] => {
  const section = body.split("#### How long each keeps")[1] ?? "";
  return [...section.matchAll(/^- \*\*(.+?)\*\*: (.+)$/gm)].map(
    (match) => [match[1] ?? "", (match[2] ?? "").trim()] as const,
  );
};

describe("syrup storage article (spec 0098 AC-6, AC-7)", () => {
  it("updates the article the editor links to", () => {
    expect(sql).toContain(`where id = '${SYRUP_STORAGE_ARTICLE.id}'`);
    expect(body.length).toBeGreaterThan(0);
  });

  it("lists every kind and type, in order, with the phrase for its SYRUP_KINDS days", () => {
    const expected = LIST.map(([label, kind, variant]) => {
      const windows: Readonly<Partial<Record<SyrupVariant, number>>> = SYRUP_KINDS[kind];
      const days = windows[variant];
      if (days === undefined) throw new Error(`${kind} has no ${variant} window`);
      const phrase = PHRASE_FOR_DAYS[days];
      if (phrase === undefined) throw new Error(`no article phrase for ${days} days`);
      return [label, phrase] as const;
    });
    expect(listed()).toEqual(expected);
  });

  it("covers every kind and type SYRUP_KINDS tracks", () => {
    const tracked = Object.entries(SYRUP_KINDS).flatMap(([kind, windows]) =>
      Object.keys(windows).map((variant) => `${kind}:${variant}`),
    );
    const covered = LIST.map(([, kind, variant]) => `${kind}:${variant}`);
    expect([...covered].sort()).toEqual([...tracked].sort());
  });

  it("keeps the spoilage signs and the guideline note", () => {
    for (const sign of ["cloudiness", "mold", "fizzing", "off smell"]) {
      expect(body).toContain(sign);
    }
    expect(body).toContain("not tested safety limits");
  });
});
