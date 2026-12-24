import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { MODAL_ROUTES } from "./modal-routes";

// Spec 0104 AC-1, AC-2: exactly the three capture flows are modals, each a
// real route file, and the list is the only place a modal presentation is set.

const SRC = fileURLToPath(new URL("..", import.meta.url));

const walk = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === "node_modules"
        ? []
        : walk(join(dir, entry.name))
      : [join(dir, entry.name)],
  );

describe("MODAL_ROUTES", () => {
  it("is exactly the three capture flows", () => {
    expect([...MODAL_ROUTES].sort()).toEqual(["bar-recipe-form", "my-recipes/new", "pantry-scan"]);
  });

  it.each(MODAL_ROUTES)("%s is a real route file", (route) => {
    expect(existsSync(join(SRC, "app", `${route}.tsx`))).toBe(true);
  });

  it("is the only source of modal presentation", () => {
    const setters = walk(SRC)
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) =>
        /presentation:\s*["'](?:modal|fullScreenModal|formSheet|transparentModal)/.test(
          readFileSync(file, "utf8"),
        ),
      )
      .map((file) => file.slice(SRC.length).split("\\").join("/"));
    expect(setters).toEqual(["app/_layout.tsx"]);
  });

  // Declared screens are ordered ahead of the rest, and a cold start with no
  // initial state opens the first one: without the anchor leading, the app
  // started on the shelf scan modal instead of Home.
  it("declares the anchor screen before the modal screens", () => {
    const layout = readFileSync(join(SRC, "app", "_layout.tsx"), "utf8");
    const screens = [...layout.matchAll(/<Stack\.Screen\b[^>]*\bname=\{([^}]+)\}/g)].map(
      (match) => match[1],
    );
    expect(screens[0]).toBe("unstable_settings.anchor");
  });
});
