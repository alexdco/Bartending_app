import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Spec 0038 AC-11 and its key invariant: no component removes a focus outline
// without drawing `color.focus` in its place. In Tailwind v4, `outline-none`
// sets `--tw-outline-style: none`, and `focus-visible:outline-2` only sets the
// width (its style reads that variable), so the pair alone draws no ring at
// all. That shipped on every nav dropdown item. A class list that turns the
// outline off and back on with a width must also turn the style back on.
// jsdom computes no Tailwind styles, so the class list is what we can check.

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [path] : [];
  });

// The class lists that turn the outline off. Class strings in this app sit on
// one line, so each quoted string on such a line is checked on its own.
const classLists = (text: string): string[] =>
  text
    .split("\n")
    .filter((line) => line.includes("outline-none") || line.includes("outline-hidden"))
    .flatMap((line) => [...line.matchAll(/"([^"]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? ""));

const tokens = (list: string) => new Set(list.split(/\s+/).filter(Boolean));

const OUTLINE_WIDTH = /^focus-visible:-?outline-\d+$/;

const missingStyle = (list: string): boolean => {
  const set = tokens(list);
  const turnsOff = set.has("outline-none") || set.has("outline-hidden");
  const setsWidth = [...set].some((token) => OUTLINE_WIDTH.test(token));
  const setsStyle = [...set].some((token) =>
    /^focus-visible:outline-(solid|dashed|dotted|double)$/.test(token),
  );
  return turnsOff && setsWidth && !setsStyle;
};

describe("focus outline class lists", () => {
  it("never turn the outline off and back on by width alone (AC-11)", () => {
    const offenders = sourceFiles(SRC_DIR).flatMap((file) =>
      classLists(readFileSync(file, "utf8"))
        .filter(missingStyle)
        .map((list) => `${relative(SRC_DIR, file)}: ${list.slice(0, 120)}`),
    );

    expect(offenders).toEqual([]);
  });

  it("flags the broken pair and accepts the fixed one", () => {
    expect(missingStyle("outline-none focus-visible:outline-2 focus-visible:outline-focus")).toBe(
      true,
    );
    expect(
      missingStyle(
        "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-focus",
      ),
    ).toBe(false);
    expect(missingStyle("focus-visible:outline-2 focus-visible:outline-focus")).toBe(false);
  });
});
