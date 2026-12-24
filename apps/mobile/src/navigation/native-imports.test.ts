import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Spec 0102 regressions found on the Android emulator:
// - react-native's SafeAreaView pads only on iOS. The app draws edge to edge,
//   so on Android a back button under it sits beneath the status bar, where
//   taps go to the system. Use react-native-safe-area-context instead.
// - Expo Router 57 runs its own copy of React Navigation. A hook imported from
//   @react-navigation/* finds no navigation object and the screen crashes.
//   Import it from expo-router/react-navigation instead.

const SRC = fileURLToPath(new URL("..", import.meta.url));

// The stale web starter (spec 0018), not part of the native app.
const EXCLUDED: ReadonlySet<string> = new Set(["components/app-tabs.web.tsx"]);

type Problem = { readonly file: string; readonly line: number; readonly message: string };

const walk = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? entry.name === "node_modules"
        ? []
        : walk(join(dir, entry.name))
      : [join(dir, entry.name)],
  );

const scan = (file: string, text: string): readonly Problem[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  return source.statements.flatMap((statement): readonly Problem[] => {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      return [];
    }
    const from = statement.moduleSpecifier.text;
    const line = source.getLineAndCharacterOfPosition(statement.getStart(source)).line + 1;
    const bindings = statement.importClause?.namedBindings;
    const names =
      bindings && ts.isNamedImports(bindings)
        ? bindings.elements.map((element) => (element.propertyName ?? element.name).text)
        : [];
    if (from === "react-native" && names.includes("SafeAreaView")) {
      return [
        {
          file,
          line,
          message: 'SafeAreaView from "react-native": use react-native-safe-area-context',
        },
      ];
    }
    if (from.startsWith("@react-navigation/")) {
      return [{ file, line, message: `import from "${from}": use expo-router/react-navigation` }];
    }
    return [];
  });
};

const format = (problems: readonly Problem[]): readonly string[] =>
  problems.map((problem) => `${problem.file}:${problem.line} ${problem.message}`);

describe("native import checker (spec 0102)", () => {
  it("rejects react-native's SafeAreaView and @react-navigation imports", () => {
    const text = [
      `import { SafeAreaView, View } from "react-native";`,
      `import { usePreventRemove } from "@react-navigation/native";`,
    ].join("\n");
    expect(format(scan("fixture.tsx", text))).toEqual([
      'fixture.tsx:1 SafeAreaView from "react-native": use react-native-safe-area-context',
      'fixture.tsx:2 import from "@react-navigation/native": use expo-router/react-navigation',
    ]);
  });

  it("accepts the safe area context and Expo Router's navigation copy", () => {
    const text = [
      `import { View } from "react-native";`,
      `import { SafeAreaView } from "react-native-safe-area-context";`,
      `import { usePreventRemove } from "expo-router/react-navigation";`,
    ].join("\n");
    expect(scan("fixture.tsx", text)).toEqual([]);
  });
});

describe("imports in apps/mobile/src (spec 0102)", () => {
  it("never pulls SafeAreaView from react-native or hooks from @react-navigation", () => {
    const files = walk(SRC)
      .map((file) => relative(SRC, file).split(sep).join("/"))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
      .filter((file) => !EXCLUDED.has(file));
    const problems = files.flatMap((file) => scan(file, readFileSync(join(SRC, file), "utf8")));
    expect(format(problems)).toEqual([]);
  });
});
