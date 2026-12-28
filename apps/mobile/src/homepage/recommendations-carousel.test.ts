// @vitest-environment jsdom
import { act, createElement, type ReactElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom 19.2.3 (matching its react) without @types/react-dom.
import * as reactDomClient from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecommendedRecipe } from "@bartendingapp/shared";

// Spec 0038 AC-4 on mobile: the home recommendations row and its "Classics to
// start with" stand in. The real RecommendationsCarousel and ClassicsCarousel
// run; the data hooks, i18next, and the native carousel and card are the
// mocked boundary, drawn as plain DOM so the choice of row is observable.

interface QueryState<T> {
  data?: T;
  error?: unknown;
  isPending: boolean;
  isSuccess: boolean;
}

const hooks = vi.hoisted(() => ({
  recommendations: vi.fn<() => QueryState<RecommendedRecipe[]>>(),
  classics: vi.fn<() => QueryState<{ id: string; name: string }[]>>(),
}));

vi.mock("./use-homepage-data", () => ({
  useHomeRecommendations: () => hooks.recommendations(),
  useHomeClassics: () => hooks.classics(),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));
vi.mock("@/recipes/recipe-card", () => ({
  RecipeCard: ({ recipe }: { recipe: { name: string } }) =>
    createElement("span", null, recipe.name),
}));
vi.mock("./carousel", () => ({
  Carousel: <T>({
    title,
    data,
    keyExtractor,
    renderItem,
  }: {
    title: string;
    data: readonly T[];
    keyExtractor: (item: T) => string;
    renderItem: (item: T) => ReactElement;
  }) =>
    createElement(
      "section",
      { "data-row": title },
      createElement("h2", null, title),
      ...data.map((item) => createElement("div", { key: keyExtractor(item) }, renderItem(item))),
    ),
  CarouselSkeleton: ({ title }: { title: string }) =>
    createElement("section", { "data-skeleton": title }),
}));

const { RecommendationsCarousel } = await import("./recommendations-carousel");

interface TestRoot {
  render(node: ReactNode): void;
  unmount(): void;
}
const { createRoot } = reactDomClient as { createRoot: (container: Element) => TestRoot };

const RECOMMENDED = "Recommended for you";
const CLASSICS_TITLE = "home.classicsTitle";

const recipe = (name: string, isFallback: boolean): RecommendedRecipe => ({
  id: name.toLowerCase(),
  name,
  baseName: name,
  imageUrl: null,
  alcoholicStatus: "Alcoholic",
  score: isFallback ? 0 : 0.6,
  isFallback,
});

const succeeded = <T>(data: T): QueryState<T> => ({ data, isPending: false, isSuccess: true });
const pending = <T>(): QueryState<T> => ({ isPending: true, isSuccess: false });
const failed = <T>(error: unknown): QueryState<T> => ({
  error,
  isPending: false,
  isSuccess: false,
});

let root: TestRoot | null = null;
let container: HTMLDivElement;

const renderRow = (onSessionError = vi.fn()) => {
  container = document.createElement("div");
  root = createRoot(container);
  act(() => root?.render(createElement(RecommendationsCarousel, { onSessionError })));
  return onSessionError;
};

const row = (title: string) => container.querySelector(`[data-row="${title}"]`);
const skeleton = (title: string) => container.querySelector(`[data-skeleton="${title}"]`);

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  hooks.recommendations.mockReset();
  hooks.classics.mockReset();
  hooks.classics.mockReturnValue(
    succeeded([
      { id: "margarita", name: "Margarita" },
      { id: "dry-martini", name: "Dry Martini" },
    ]),
  );
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

describe("mobile RecommendationsCarousel classics fallback (AC-4)", () => {
  it("shows classics when every recommendation is the A to Z fallback", () => {
    hooks.recommendations.mockReturnValue(
      succeeded([recipe("100% Winter Vitamin", true), recipe("1000W Thumper", true)]),
    );

    renderRow();

    expect(row(CLASSICS_TITLE)?.textContent).toContain("Margarita");
    expect(row(RECOMMENDED)).toBeNull();
    expect(container.textContent).not.toContain("100% Winter Vitamin");
  });

  it("shows classics when the recommendations come back empty", () => {
    hooks.recommendations.mockReturnValue(succeeded([]));

    renderRow();

    expect(row(CLASSICS_TITLE)?.textContent).toContain("Dry Martini");
  });

  it("shows real recommendations and never mounts classics", () => {
    hooks.recommendations.mockReturnValue(
      succeeded([recipe("Casa Blanca", false), recipe("Abbey Martini", true)]),
    );

    renderRow();

    expect(row(RECOMMENDED)?.textContent).toContain("Casa Blanca");
    expect(row(CLASSICS_TITLE)).toBeNull();
    expect(hooks.classics).not.toHaveBeenCalled();
  });

  it("shows only the skeleton while recommendations load, with no classics flash", () => {
    hooks.recommendations.mockReturnValue(pending());

    renderRow();

    expect(skeleton(RECOMMENDED)).not.toBeNull();
    expect(row(CLASSICS_TITLE)).toBeNull();
    expect(hooks.classics).not.toHaveBeenCalled();
  });

  it("renders nothing, and no classics, when recommendations fail", () => {
    hooks.recommendations.mockReturnValue(failed(new Error("offline")));

    const onSessionError = renderRow();

    expect(container.childElementCount).toBe(0);
    expect(hooks.classics).not.toHaveBeenCalled();
    expect(onSessionError).not.toHaveBeenCalled();
  });

  it("asks for a new session when recommendations fail for lack of one", () => {
    hooks.recommendations.mockReturnValue(failed({ code: "28000" }));

    const onSessionError = renderRow();

    expect(onSessionError).toHaveBeenCalled();
  });

  it("renders nothing when the fallback stands in but no classics exist", () => {
    hooks.recommendations.mockReturnValue(succeeded([recipe("A1", true)]));
    hooks.classics.mockReturnValue(succeeded([]));

    renderRow();

    expect(container.childElementCount).toBe(0);
  });
});
