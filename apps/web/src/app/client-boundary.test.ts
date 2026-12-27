import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A server rendered route that renders a component calling a client only hook
// (TanStack Query, React state, our favorites hooks) fails at request time with
// a 500, and typecheck cannot see it. This guard caught RecipeCard on
// /popular/[region] (spec 0010 AC-1): the component must open with "use client".

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALE_DIR = join(SRC_DIR, "app", "[locale]");

// next-intl hooks also run in server components, so they are allowed there.
const SERVER_SAFE_HOOKS = new Set([
  "useTranslations",
  "useLocale",
  "useFormatter",
  "useNow",
  "useMessages",
  "useTimeZone",
]);

const isClientModule = (text: string) => /^\s*(\/\/[^\n]*\n\s*)*["']use client["']/.test(text);

const clientHooksCalled = (text: string) =>
  [...text.matchAll(/\b(use[A-Z]\w*)\s*\(/g)]
    .map((match) => match[1] ?? "")
    .filter((hook) => !SERVER_SAFE_HOOKS.has(hook));

const listFiles = (dir: string): readonly string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });

const resolveAlias = (specifier: string): string | null => {
  const base = join(SRC_DIR, specifier.slice("@/".length));
  const candidate = [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx")].find(existsSync);
  return candidate ?? null;
};

const localImports = (text: string) =>
  [...text.matchAll(/from\s+["'](@\/[^"']+)["']/g)].map((match) => match[1] ?? "");

const serverRouteFiles = listFiles(LOCALE_DIR).filter(
  (file) => file.endsWith("page.tsx") && !isClientModule(readFileSync(file, "utf8")),
);

describe("server routes only render client hooks behind a use client boundary", () => {
  it.each(serverRouteFiles.map((file) => [relative(SRC_DIR, file), file]))("%s", (_label, file) => {
    const offenders = localImports(readFileSync(file, "utf8"))
      .map(resolveAlias)
      .filter((path): path is string => path !== null && path.endsWith(".tsx"))
      .filter((path) => {
        const text = readFileSync(path, "utf8");
        return !isClientModule(text) && clientHooksCalled(text).length > 0;
      })
      .map((path) => relative(SRC_DIR, path));

    expect(offenders).toEqual([]);
  });
});
