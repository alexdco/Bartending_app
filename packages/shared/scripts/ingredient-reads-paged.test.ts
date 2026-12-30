import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The catalog has more than 1,000 ingredients and PostgREST returns at most
// 1,000 rows per select (supabase/config.toml max_rows), so a script that
// reads `ingredients` in one select silently drops the rest. Every list read
// goes through `fetchAllRows`; a read of one row (single, maybeSingle) or a
// write is fine on its own.

const SCRIPTS_DIR = new URL(".", import.meta.url);
const INGREDIENTS_FROM = 'from("ingredients")';
const ONE_ROW_OR_WRITE = /\.(single|maybeSingle|update|upsert|insert|delete)\(/;

/** Each `from("ingredients")` read that is not inside a `fetchAllRows` call, as "file:line". */
function unpagedIngredientReads(file: string, source: string): string[] {
  const found: string[] = [];
  let at = source.indexOf(INGREDIENTS_FROM);
  while (at !== -1) {
    const statementEnd = source.indexOf(";", at);
    const statement = source.slice(at, statementEnd === -1 ? undefined : statementEnd);
    const before = source.slice(Math.max(0, at - 300), at);
    const insidePager = before.lastIndexOf("fetchAllRows(") > before.lastIndexOf(";");
    if (!insidePager && !ONE_ROW_OR_WRITE.test(statement)) {
      found.push(`${file}:${source.slice(0, at).split("\n").length}`);
    }
    at = source.indexOf(INGREDIENTS_FROM, at + INGREDIENTS_FROM.length);
  }
  return found;
}

describe("ingredient reads in scripts", () => {
  it("page every list read of ingredients through fetchAllRows", () => {
    const files = readdirSync(SCRIPTS_DIR).filter(
      (name) => name.endsWith(".ts") && !name.endsWith(".test.ts"),
    );

    const unpaged = files.flatMap((name) =>
      unpagedIngredientReads(name, readFileSync(new URL(name, SCRIPTS_DIR), "utf8")),
    );

    expect(unpaged).toEqual([]);
  });

  it("flags a single select of ingredients", () => {
    const source = `const { data } = await supabase.from("ingredients").select("id, category");`;

    expect(unpagedIngredientReads("x.ts", source)).toEqual(["x.ts:1"]);
  });

  it("accepts a paged read, including a filter built inside the pager", () => {
    const source = [
      'const rows = await fetchAllRows("ingredients", (from, to) => {',
      '  const query = supabase.from("ingredients").select("id").order("id");',
      "  return query.range(from, to);",
      "});",
    ].join("\n");

    expect(unpagedIngredientReads("x.ts", source)).toEqual([]);
  });

  it("accepts a one row read and a write", () => {
    const source = [
      'const one = await supabase.from("ingredients").select("id").eq("id", id).maybeSingle();',
      'await supabase.from("ingredients").update({ category }).eq("id", id);',
    ].join("\n");

    expect(unpagedIngredientReads("x.ts", source)).toEqual([]);
  });
});
