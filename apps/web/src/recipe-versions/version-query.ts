import type { MocktailPicks, RecipeVersionOrigin, VersionSwap } from "@bartendingapp/shared";

// Spec 0083: the query strings of the recipe page (`?version=<id>`, AC-6)
// and of the version editor (where a new version starts, AC-1, AC-11, AC-12).

export const VERSION_QUERY = "version";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type QueryValue = string | string[] | undefined;

const first = (value: QueryValue): string | undefined => (Array.isArray(value) ? value[0] : value);

/** A uuid query value, or null when absent or malformed (then Original shows). */
export function parseVersionQuery(value: QueryValue): string | null {
  const raw = first(value);
  return raw !== undefined && UUID_PATTERN.test(raw) ? raw.toLowerCase() : null;
}

/** Where a new version's prefill comes from. */
export type EditorStart =
  | { readonly kind: "recipe" }
  | { readonly kind: "mocktail"; readonly picks: MocktailPicks }
  | { readonly kind: "swap"; readonly swap: VersionSwap };

export const RECIPE_START: EditorStart = { kind: "recipe" };

export function editorStartOrigin(start: EditorStart): RecipeVersionOrigin {
  return start.kind === "mocktail"
    ? "mocktail"
    : start.kind === "swap"
      ? "substitution"
      : "recipe_page";
}

/** The editor query for a start; picks are `lineKey:ingredientId` pairs. */
export function editorStartQuery(start: EditorStart): Record<string, string> {
  switch (start.kind) {
    case "recipe":
      return {};
    case "mocktail":
      return {
        from: "mocktail",
        picks: Object.entries(start.picks)
          .map(([lineKey, id]) => `${lineKey}:${id}`)
          .join(","),
      };
    case "swap":
      return {
        from: "swap",
        orig: start.swap.originalIngredientId,
        sub: start.swap.substituteIngredientId,
        subName: start.swap.substituteName,
        ratio: String(start.swap.ratio),
      };
  }
}

export interface EditorSearchParams {
  readonly from?: QueryValue;
  readonly picks?: QueryValue;
  readonly orig?: QueryValue;
  readonly sub?: QueryValue;
  readonly subName?: QueryValue;
  readonly ratio?: QueryValue;
}

/** Reads the start back; anything malformed starts from the plain recipe. */
export function parseEditorStart(params: EditorSearchParams): EditorStart {
  const from = first(params.from);
  if (from === "mocktail") {
    const picks = (first(params.picks) ?? "")
      .split(",")
      .map((pair) => pair.split(":"))
      .filter(
        (pair): pair is [string, string] =>
          pair.length === 2 && /^\d+$/.test(pair[0] ?? "") && UUID_PATTERN.test(pair[1] ?? ""),
      );
    return { kind: "mocktail", picks: Object.fromEntries(picks) };
  }
  if (from === "swap") {
    const orig = parseVersionQuery(params.orig);
    const sub = parseVersionQuery(params.sub);
    const subName = (first(params.subName) ?? "").trim().slice(0, 80);
    const ratio = Number(first(params.ratio));
    if (orig && sub && subName.length > 0 && Number.isFinite(ratio) && ratio > 0) {
      return {
        kind: "swap",
        swap: {
          originalIngredientId: orig,
          substituteIngredientId: sub,
          substituteName: subName,
          ratio,
        },
      };
    }
  }
  return RECIPE_START;
}
