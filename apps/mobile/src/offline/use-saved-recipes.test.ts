// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { IsRestoringProvider, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-12: the list behind Home's Saved for offline section, read
// from the restored query cache and ordered by the keep set. The cache, the
// keep set, and the shared list rules are real.

const mode = vi.hoisted(() => ({ locale: "en", mocktailsOnly: false }));
vi.mock("@/i18n", () => ({ useActiveLocale: () => mode.locale }));
vi.mock("@/mocktails/mocktails-context", () => ({ useMocktailsOnly: () => mode.mocktailsOnly }));

const { useSavedRecipes } = await import("./use-saved-recipes");
const keepSet = await import("./keep-set");
type Saved = ReturnType<typeof useSavedRecipes>;

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];

let queryClient: QueryClient;
function renderSaved({ restoring = false } = {}) {
  const result = { current: undefined as unknown as Saved };
  const Probe = () => {
    result.current = useSavedRecipes();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() =>
    root.render(
      createElement(
        QueryClientProvider,
        { client: queryClient },
        createElement(IsRestoringProvider, { value: restoring }, createElement(Probe)),
      ),
    ),
  );
  return result;
}

const save = (id: string, locale = "en", overrides: Record<string, unknown> = {}) =>
  queryClient.setQueryData(["recipes", "detail", id, locale], {
    id,
    name: `${id} (${locale})`,
    imageUrl: `https://img/${id}.webp`,
    mocktailSafe: true,
    ...overrides,
  });
const ids = (saved: Saved) => saved?.map((item) => item.id);

beforeEach(() => {
  mode.locale = "en";
  mode.mocktailsOnly = false;
  keepSet.setKeepSetRecentIds([]);
  keepSet.setKeepSetFavoriteIds([]);
  queryClient = new QueryClient();
});

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
  queryClient.clear();
});

describe("useSavedRecipes (spec 0114 AC-12)", () => {
  it("is null while the saved cache is still restoring", () => {
    save("negroni");

    expect(renderSaved({ restoring: true }).current).toBeNull();
  });

  it("lists recently viewed first, then favorites, then any other saved recipe", () => {
    ["mojito", "negroni", "daiquiri", "old-cuban"].forEach((id) => save(id));
    keepSet.setKeepSetRecentIds(["negroni", "mojito"]);
    keepSet.setKeepSetFavoriteIds(["old-cuban", "negroni"]);

    expect(ids(renderSaved().current)).toEqual(["negroni", "mojito", "old-cuban", "daiquiri"]);
  });

  it("gives each entry its name and photo", () => {
    save("negroni");

    expect(renderSaved().current).toEqual([
      { id: "negroni", name: "negroni (en)", imageUrl: "https://img/negroni.webp" },
    ]);
  });

  it("shows one entry per recipe, in the current locale's copy when there is one (AC-11)", () => {
    mode.locale = "es";
    save("negroni", "en");
    save("negroni", "es");
    save("mojito", "fr");

    expect(renderSaved().current?.map((item) => item.name)).toEqual([
      "negroni (es)",
      "mojito (fr)",
    ]);
  });

  it("leaves out recipes that aren't mocktail safe in mocktails only mode", () => {
    mode.mocktailsOnly = true;
    save("negroni", "en", { mocktailSafe: false });
    save("virgin-mojito");

    expect(ids(renderSaved().current)).toEqual(["virgin-mojito"]);
  });

  it("skips a keep set id with no saved copy, and a null copy", () => {
    queryClient.setQueryData(["recipes", "detail", "hidden", "en"], null);
    save("mojito");
    keepSet.setKeepSetRecentIds(["never-saved", "hidden", "mojito"]);

    expect(ids(renderSaved().current)).toEqual(["mojito"]);
  });

  it("ignores other queries in the cache", () => {
    queryClient.setQueryData(["recipes", "list", "en"], [{ id: "x" }]);
    queryClient.setQueryData(["glossary", "en"], []);

    expect(renderSaved().current).toEqual([]);
  });
});
