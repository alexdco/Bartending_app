import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// A server rendered route that renders a component calling a client only hook
// (TanStack Query, React state, our favorites hooks) fails at request time with
// a 500, and typecheck cannot see it. This guard caught RecipeCard on
// /popular/[region] (spec 0010 AC-1): the component must open with "use client".
//
// It starts from every server page.tsx and layout.tsx under app/[locale] and
// follows local imports (`@/` and relative) through any depth, stopping at a
// "use client" module, since everything below that boundary is client code.
// Every server .tsx module it reaches must not call a client hook.

const SRC_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
const LOCALE_DIR = join(SRC_DIR, "app", "[locale]");
const ENTRY_NAMES = new Set(["page.tsx", "layout.tsx"]);

// next-intl hooks also run in server components, so they are allowed there,
// as is React's useId.
const SERVER_SAFE_HOOKS = new Set([
  "useTranslations",
  "useLocale",
  "useFormatter",
  "useNow",
  "useMessages",
  "useTimeZone",
  "useId",
]);

const isClientModule = (text: string) => /^\s*(\/\/[^\n]*\n\s*)*["']use client["']/.test(text);

// Blank out comments and string literals so a hook named in a comment or a
// string does not count as a call. One alternation, so whichever starts first
// wins: a `//` inside a string stays a string, a quote inside a comment stays a comment.
const stripCommentsAndStrings = (text: string) =>
  text.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`/g,
    " ",
  );

// A bare call such as `useQuery(`: not a method call (`x.useThing(`) and not a
// hook definition (`function useThing(`).
const clientHooksCalled = (text: string): readonly string[] =>
  [...stripCommentsAndStrings(text).matchAll(/(?<![.\w])(?<!function\s+)(use[A-Z]\w*)\s*\(/g)]
    .map((match) => match[1] ?? "")
    .filter((hook) => !SERVER_SAFE_HOOKS.has(hook));

const listFiles = (dir: string): readonly string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });

const resolveModule = (base: string): string | null =>
  [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")].find(
    (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
  ) ?? null;

const resolveImport = (fromFile: string, specifier: string): string | null => {
  if (specifier.startsWith("@/")) return resolveModule(join(SRC_DIR, specifier.slice("@/".length)));
  if (specifier.startsWith(".")) return resolveModule(resolve(dirname(fromFile), specifier));
  return null;
};

const importSpecifiers = (text: string): readonly string[] =>
  [...text.matchAll(/(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g)].map(
    (match) => match[1] ?? "",
  );

const localImports = (file: string): readonly string[] =>
  importSpecifiers(readFileSync(file, "utf8"))
    .map((specifier) => resolveImport(file, specifier))
    .filter((path): path is string => path !== null);

// Every server module reachable from `entry` without crossing a "use client" boundary.
const serverReachable = (entry: string): readonly string[] => {
  const walk = (queue: readonly string[], seen: ReadonlySet<string>): ReadonlySet<string> => {
    const [next, ...rest] = queue;
    if (next === undefined) return seen;
    if (seen.has(next) || isClientModule(readFileSync(next, "utf8"))) return walk(rest, seen);
    return walk([...rest, ...localImports(next)], new Set([...seen, next]));
  };
  return [...walk([entry], new Set())];
};

const offendersFrom = (entry: string): readonly string[] =>
  serverReachable(entry)
    .filter(
      (path) => path.endsWith(".tsx") && clientHooksCalled(readFileSync(path, "utf8")).length > 0,
    )
    .map((path) => relative(SRC_DIR, path));

const serverEntryFiles = listFiles(LOCALE_DIR).filter(
  (file) =>
    ENTRY_NAMES.has(file.split(/[\\/]/).pop() ?? "") && !isClientModule(readFileSync(file, "utf8")),
);

describe("guard helpers", () => {
  it("ignores hooks named in comments and strings", () => {
    const text = [
      "// useQuery( is mentioned here",
      "/* useState( too */",
      'const label = "useEffect(";',
      "const url = 'https://example.com/useMemo(';",
    ].join("\n");
    expect(clientHooksCalled(text)).toEqual([]);
  });

  it("ignores method calls and hook definitions", () => {
    expect(clientHooksCalled("router.useSomething(); function useThing() {}")).toEqual([]);
  });

  it("still catches a real client hook call", () => {
    expect(clientHooksCalled('const t = useTranslations("x");\nconst q = useQuery({});')).toEqual([
      "useQuery",
    ]);
  });

  it("finds at least one server entry, including a layout", () => {
    expect(serverEntryFiles.some((file) => file.endsWith("layout.tsx"))).toBe(true);
    expect(serverEntryFiles.some((file) => file.endsWith("page.tsx"))).toBe(true);
  });
});

describe("server routes only render client hooks behind a use client boundary", () => {
  it.each(serverEntryFiles.map((file) => [relative(SRC_DIR, file), file]))("%s", (_label, file) => {
    expect(offendersFrom(file)).toEqual([]);
  });
});
