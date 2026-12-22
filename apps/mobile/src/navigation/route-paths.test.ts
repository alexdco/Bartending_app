import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

import { TAB_PATHS as DECLARED_TAB_PATHS } from "./go-to-tab";

// Only TAB_PATHS is read here; the real expo-router is React Native source
// that does not load under node.
vi.mock("expo-router", () => ({ router: {} }));

// Spec 0102 AC-10: every in app navigation targets a real route file, tab
// paths are reached only through `goToTab` or `dismissToTab` (a raw push,
// navigate, or replace to a tab stacks a second tab bar from a stack screen,
// and a raw dismissTo does nothing from a tab), those helpers only ever get a
// tab path, and no navigation call hides its path from typed routes with
// `as never`. Typed routes only exist
// after the dev server has run, so on a clean checkout and in CI this test is
// the real guard.

const SRC = fileURLToPath(new URL("..", import.meta.url));
const APP = join(SRC, "app");

// The stale web starter (spec 0018), not part of the native app, and the
// helper module itself, the one place allowed a raw router call to a tab.
const EXCLUDED: ReadonlySet<string> = new Set([
  "components/app-tabs.web.tsx",
  "navigation/go-to-tab.ts",
]);

const ROUTER_METHODS: ReadonlySet<string> = new Set(["push", "navigate", "replace", "dismissTo"]);
const TAB_HELPERS: ReadonlySet<string> = new Set(["goToTab", "dismissToTab"]);
const HELPER_MODULE = "@/navigation/go-to-tab";

// Stands for one `${...}` segment of a template literal path.
const DYNAMIC = "\u0000dynamic";

type Usage = {
  readonly file: string;
  readonly line: number;
  // A router method, a tab helper, or null for an href prop or a bare pathname.
  readonly kind: "router" | "helper" | null;
  readonly method: string | null;
  readonly path: string;
};

type Cast = { readonly file: string; readonly line: number };

type Problem = { readonly file: string; readonly line: number; readonly message: string };

const walk = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === "node_modules"
        ? []
        : walk(join(dir, entry.name))
      : [join(dir, entry.name)],
  );

const toPosix = (path: string): string => path.split(sep).join("/");

// --- Route set from the files under src/app -------------------------------

const isRouteFile = (relPath: string): boolean => {
  const name = relPath.split("/").at(-1) ?? "";
  return (
    /\.tsx?$/.test(name) &&
    !name.startsWith("_layout") &&
    !name.startsWith("+") &&
    !/\.web\.tsx?$/.test(name) &&
    !/\.test\.tsx?$/.test(name)
  );
};

// "(tabs)/index.tsx" -> [], "recipe/[id]/index.tsx" -> ["recipe", "[id]"]
const routeSegments = (relPath: string): readonly string[] => {
  const segments = relPath
    .replace(/\.tsx?$/, "")
    .split("/")
    .filter((segment) => !/^\(.+\)$/.test(segment));
  return segments.at(-1) === "index" ? segments.slice(0, -1) : segments;
};

const appFiles = walk(APP).map((file) => toPosix(relative(APP, file)));
const routes: readonly (readonly string[])[] = appFiles.filter(isRouteFile).map(routeSegments);

const toPath = (segments: readonly string[]): string => `/${segments.join("/")}`;

const TAB_PATHS: ReadonlySet<string> = new Set(
  appFiles
    .filter((file) => file.startsWith("(tabs)/") && isRouteFile(file))
    .map((file) => toPath(routeSegments(file))),
);

// --- Path matching --------------------------------------------------------

const pathSegments = (path: string): readonly string[] =>
  path
    .split(/[?#]/)[0]
    .split("/")
    .filter((segment) => segment.length > 0);

const matchesRoute = (path: readonly string[], route: readonly string[]): boolean => {
  const [head, ...rest] = route;
  if (head === undefined) return path.length === 0;
  if (/^\[\.\.\..+\]$/.test(head)) return path.length > 0;
  const [first, ...remaining] = path;
  if (first === undefined) return false;
  const segmentMatches = /^\[.+\]$/.test(head) || first === DYNAMIC || first === head;
  return segmentMatches && matchesRoute(remaining, rest);
};

const matchesAnyRoute = (path: string, routeList: readonly (readonly string[])[]): boolean =>
  routeList.some((route) => matchesRoute(pathSegments(path), route));

const isTabPath = (path: string, tabs: ReadonlySet<string>): boolean => {
  const segments = pathSegments(path);
  return !segments.includes(DYNAMIC) && tabs.has(toPath(segments));
};

// --- Extraction from source ----------------------------------------------

const unwrap = (node: ts.Expression): ts.Expression =>
  ts.isParenthesizedExpression(node) ||
  ts.isAsExpression(node) ||
  ts.isSatisfiesExpression(node) ||
  ts.isNonNullExpression(node)
    ? unwrap(node.expression)
    : node;

// Same file `const NAME = "..."` declarations, so a named path still counts.
const constStrings = (source: ts.SourceFile): ReadonlyMap<string, ts.Expression> => {
  const found: [string, ts.Expression][] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isVariableDeclarationList(node.parent) &&
      (node.parent.flags & ts.NodeFlags.Const) !== 0
    ) {
      found.push([node.name.text, node.initializer]);
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return new Map(found);
};

// Every path a value can be: both branches of a conditional, a template
// literal with each `${...}` as one dynamic segment, the `pathname` of an
// href object. Values that are not paths (external URLs, unresolvable
// identifiers) give nothing.
const pathsOf = (
  node: ts.Expression,
  consts: ReadonlyMap<string, ts.Expression>,
  seen: ReadonlySet<string> = new Set(),
): readonly string[] => {
  const value = unwrap(node);
  if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
    return value.text.startsWith("/") ? [value.text] : [];
  }
  if (ts.isTemplateExpression(value)) {
    const text =
      value.head.text + value.templateSpans.map((span) => DYNAMIC + span.literal.text).join("");
    // A `${...}` inside a segment makes the whole segment dynamic.
    const normalized = text
      .split("/")
      .map((segment) => (segment.includes(DYNAMIC) ? DYNAMIC : segment))
      .join("/");
    return normalized.startsWith("/") ? [normalized] : [];
  }
  if (ts.isConditionalExpression(value)) {
    return [...pathsOf(value.whenTrue, consts, seen), ...pathsOf(value.whenFalse, consts, seen)];
  }
  if (ts.isObjectLiteralExpression(value)) {
    return value.properties.flatMap((property) =>
      ts.isPropertyAssignment(property) &&
      ts.isIdentifier(property.name) &&
      property.name.text === "pathname"
        ? pathsOf(property.initializer, consts, seen)
        : [],
    );
  }
  if (ts.isIdentifier(value) && !seen.has(value.text)) {
    const initializer = consts.get(value.text);
    return initializer ? pathsOf(initializer, consts, new Set([...seen, value.text])) : [];
  }
  return [];
};

// Local name -> helper name, for goToTab and dismissToTab imported from the
// helper module (an alias like `import { goToTab as go }` still counts). A
// same named function from anywhere else is not a helper.
const helperImports = (source: ts.SourceFile): ReadonlyMap<string, string> =>
  new Map(
    source.statements.flatMap((statement): readonly [string, string][] => {
      if (
        !ts.isImportDeclaration(statement) ||
        !ts.isStringLiteral(statement.moduleSpecifier) ||
        statement.moduleSpecifier.text !== HELPER_MODULE
      ) {
        return [];
      }
      const bindings = statement.importClause?.namedBindings;
      return bindings && ts.isNamedImports(bindings)
        ? bindings.elements.flatMap((element): readonly [string, string][] => {
            const imported = (element.propertyName ?? element.name).text;
            return TAB_HELPERS.has(imported) ? [[element.name.text, imported]] : [];
          })
        : [];
    }),
  );

const hasNeverCast = (node: ts.Node): boolean =>
  (ts.isAsExpression(node) && node.type.kind === ts.SyntaxKind.NeverKeyword) ||
  (ts.forEachChild(node, (child) => (hasNeverCast(child) ? true : undefined)) ?? false);

const scanSource = (
  file: string,
  text: string,
): { readonly usages: readonly Usage[]; readonly casts: readonly Cast[] } => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const consts = constStrings(source);
  const helpers = helperImports(source);
  const lineOf = (node: ts.Node): number =>
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;

  const usages: Usage[] = [];
  const casts: Cast[] = [];
  // Object literal args of a navigation call are counted with that call, not
  // again as a bare `pathname`.
  const claimed = new Set<ts.Node>();

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ROUTER_METHODS.has(node.expression.name.text) &&
      node.arguments[0]
    ) {
      const arg = node.arguments[0];
      const method = node.expression.name.text;
      const paths = pathsOf(arg, consts);
      const inner = unwrap(arg);
      if (ts.isObjectLiteralExpression(inner)) claimed.add(inner);
      paths.forEach((path) =>
        usages.push({ file, line: lineOf(node), kind: "router", method, path }),
      );
      if (paths.length > 0 && hasNeverCast(arg)) casts.push({ file, line: lineOf(node) });
    }
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      helpers.has(node.expression.text) &&
      node.arguments[0]
    ) {
      const arg = node.arguments[0];
      const method = helpers.get(node.expression.text) ?? null;
      const paths = pathsOf(arg, consts);
      const inner = unwrap(arg);
      if (ts.isObjectLiteralExpression(inner)) claimed.add(inner);
      paths.forEach((path) =>
        usages.push({ file, line: lineOf(node), kind: "helper", method, path }),
      );
      if (paths.length > 0 && hasNeverCast(arg)) casts.push({ file, line: lineOf(node) });
    }
    if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === "href" &&
      node.initializer &&
      ts.isJsxExpression(node.initializer) &&
      node.initializer.expression
    ) {
      const expression = node.initializer.expression;
      const inner = unwrap(expression);
      if (ts.isObjectLiteralExpression(inner)) claimed.add(inner);
      const paths = pathsOf(expression, consts);
      paths.forEach((path) =>
        usages.push({ file, line: lineOf(node), kind: null, method: null, path }),
      );
      if (paths.length > 0 && hasNeverCast(expression)) casts.push({ file, line: lineOf(node) });
    }
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === "href") {
      const initializer = node.initializer;
      if (initializer && ts.isStringLiteral(initializer) && initializer.text.startsWith("/")) {
        usages.push({ file, line: lineOf(node), kind: null, method: null, path: initializer.text });
      }
    }
    if (ts.isObjectLiteralExpression(node) && !claimed.has(node)) {
      node.properties.forEach((property) => {
        if (
          ts.isPropertyAssignment(property) &&
          ts.isIdentifier(property.name) &&
          property.name.text === "pathname"
        ) {
          pathsOf(property.initializer, consts).forEach((path) =>
            usages.push({ file, line: lineOf(property), kind: null, method: null, path }),
          );
        }
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { usages, casts };
};

const findProblems = (
  scanned: { readonly usages: readonly Usage[]; readonly casts: readonly Cast[] },
  routeList: readonly (readonly string[])[],
  tabs: ReadonlySet<string>,
): readonly Problem[] => [
  ...scanned.usages.flatMap((usage): readonly Problem[] => {
    const shown = usage.path.replaceAll(DYNAMIC, "${…}");
    const missing: readonly Problem[] = matchesAnyRoute(usage.path, routeList)
      ? []
      : [{ file: usage.file, line: usage.line, message: `no route file for "${shown}"` }];
    const tab: readonly Problem[] =
      usage.kind === "router" && isTabPath(usage.path, tabs)
        ? [
            {
              file: usage.file,
              line: usage.line,
              message: `${usage.method}("${shown}") targets a tab: use goToTab`,
            },
          ]
        : usage.kind === "helper" && !isTabPath(usage.path, tabs)
          ? [
              {
                file: usage.file,
                line: usage.line,
                message: `${usage.method}("${shown}") is not a tab: use router.push`,
              },
            ]
          : [];
    return [...missing, ...tab];
  }),
  ...scanned.casts.map((cast) => ({
    file: cast.file,
    line: cast.line,
    message: "navigation call carries an `as never` cast",
  })),
];

const format = (problems: readonly Problem[]): readonly string[] =>
  problems.map((problem) => `${problem.file}:${problem.line} ${problem.message}`);

const scanFixture = (text: string) =>
  findProblems(scanSource("fixture.tsx", text), routes, TAB_PATHS);

// --- Tests ----------------------------------------------------------------

describe("route set (spec 0102)", () => {
  it("derives the six tab paths from the (tabs) group, matching TAB_PATHS in go-to-tab", () => {
    expect([...TAB_PATHS].sort()).toEqual([...DECLARED_TAB_PATHS].sort());
    expect(TAB_PATHS.size).toBe(6);
  });

  it("strips groups and a trailing index, and keeps dynamic segments", () => {
    expect(routeSegments("(tabs)/index.tsx")).toEqual([]);
    expect(routeSegments("recipe/[id]/index.tsx")).toEqual(["recipe", "[id]"]);
    expect(matchesAnyRoute(`/recipe/${DYNAMIC}/more-like-this`, routes)).toBe(true);
    expect(matchesAnyRoute("/recipe/123?from=search", routes)).toBe(true);
  });
});

describe("checker fixtures (spec 0102 AC-10)", () => {
  it("rejects a path with no route file", () => {
    expect(format(scanFixture(`router.push("/no-such-screen");`))).toEqual([
      'fixture.tsx:1 no route file for "/no-such-screen"',
    ]);
  });

  it("rejects a push to a tab path", () => {
    expect(format(scanFixture(`router.push("/pantry");`))).toEqual([
      'fixture.tsx:1 push("/pantry") targets a tab: use goToTab',
    ]);
  });

  it("rejects a raw dismissTo to a tab path", () => {
    expect(format(scanFixture(`router.dismissTo("/pantry");`))).toEqual([
      'fixture.tsx:1 dismissTo("/pantry") targets a tab: use goToTab',
    ]);
  });

  it("rejects replace and navigate to a tab, both branches of a conditional, and href objects", () => {
    const problems = scanFixture(
      [
        `router.replace("/");`,
        `router.navigate(ok ? "/search" : "/learn");`,
        `router.push({ pathname: "/popular", params: { region } });`,
      ].join("\n"),
    );
    expect(problems.map((problem) => problem.line)).toEqual([1, 2, 3]);
  });

  it("rejects goToTab or dismissToTab with a path that is not a tab", () => {
    const problems = scanFixture(
      [
        `import { dismissToTab, goToTab as go } from "@/navigation/go-to-tab";`,
        `go("/recipe/1");`,
        `dismissToTab({ pathname: "/learn" });`,
      ].join("\n"),
    );
    expect(format(problems)).toEqual([
      'fixture.tsx:2 goToTab("/recipe/1") is not a tab: use router.push',
      'fixture.tsx:3 dismissToTab("/learn") is not a tab: use router.push',
    ]);
  });

  it("ignores a same named function not imported from the helper module", () => {
    expect(format(scanFixture(`goToTab("/recipe/1");`))).toEqual([]);
  });

  it("rejects an `as never` cast on a navigation call", () => {
    expect(format(scanFixture('router.push("/learn" as never);'))).toEqual([
      "fixture.tsx:1 navigation call carries an `as never` cast",
    ]);
  });

  it("accepts the helpers to a tab, pushes to stack screens, and external URLs", () => {
    const problems = scanFixture(
      [
        `import { dismissToTab, goToTab } from "@/navigation/go-to-tab";`,
        `goToTab({ pathname: "/popular", params: { region } });`,
        `dismissToTab("/");`,
        `router.dismissTo("/recipe/1");`,
        "router.push(`/recipe/${id}`);",
        "router.push(`/learn/${category}/${id}`);",
        `const PATH = "/account"; router.push(PATH);`,
        `Linking.openURL("https://example.com");`,
        `<Link href="/learn" />;`,
        `list.push(item);`,
      ].join("\n"),
    );
    expect(format(problems)).toEqual([]);
  });
});

describe("navigation in apps/mobile/src (spec 0102 AC-10)", () => {
  it("targets real routes, reaches tabs only through goToTab, and has no `as never` casts", () => {
    const files = walk(SRC)
      .map((file) => toPosix(relative(SRC, file)))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => !EXCLUDED.has(file));

    const problems = files.flatMap((file) =>
      findProblems(scanSource(file, readFileSync(join(SRC, file), "utf8")), routes, TAB_PATHS),
    );
    expect(format(problems)).toEqual([]);
  });
});
