// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { RecommendedRecipe } from "@bartendingapp/shared";
import en from "../../messages/en.json";

// Spec 0038 AC-4: the home recommendations row and its "Classics to start
// with" stand in. The real carousels render; the two data hooks and the
// recipe card (its own favorites and image plumbing) are the mocked boundary.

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
vi.mock("@/recipes/recipe-card", () => ({
  RecipeCard: ({ recipe }: { recipe: { name: string } }) =>
    createElement("a", { href: "#" }, recipe.name),
}));
vi.mock("@/i18n/navigation", () => ({
  Link: ({ children, href }: { children: ReactNode; href: string }) =>
    createElement("a", { href }, children),
}));

const { RecommendationsCarousel } = await import("./recommendations-carousel");

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  children?: ReactNode;
}>;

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

const CLASSICS = [
  { id: "margarita", name: "Margarita" },
  { id: "dry-martini", name: "Dry Martini" },
];

const renderRow = (onSessionError = vi.fn()) => {
  render(
    createElement(
      IntlProvider,
      { locale: "en", messages: en },
      createElement(RecommendationsCarousel, { onSessionError }),
    ),
  );
  return onSessionError;
};

const heading = (name: string) => screen.queryByRole("heading", { name });

beforeEach(() => {
  hooks.recommendations.mockReset();
  hooks.classics.mockReset();
  hooks.classics.mockReturnValue(succeeded(CLASSICS));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("RecommendationsCarousel classics fallback (AC-4)", () => {
  it("shows classics when every recommendation is the A to Z fallback", () => {
    hooks.recommendations.mockReturnValue(
      succeeded([recipe("100% Winter Vitamin", true), recipe("1000W Thumper", true)]),
    );

    renderRow();

    expect(heading(en.home.classicsTitle)).not.toBeNull();
    expect(screen.getByText("Margarita")).toBeTruthy();
    expect(heading(en.home.recommendedForYou)).toBeNull();
    expect(screen.queryByText("100% Winter Vitamin")).toBeNull();
  });

  it("shows classics when the recommendations come back empty", () => {
    hooks.recommendations.mockReturnValue(succeeded([]));

    renderRow();

    expect(heading(en.home.classicsTitle)).not.toBeNull();
    expect(screen.getByText("Dry Martini")).toBeTruthy();
  });

  it("shows real recommendations and never mounts classics", () => {
    hooks.recommendations.mockReturnValue(
      succeeded([recipe("Casa Blanca", false), recipe("Cuba Libre", false)]),
    );

    renderRow();

    expect(heading(en.home.recommendedForYou)).not.toBeNull();
    expect(screen.getByText("Casa Blanca")).toBeTruthy();
    expect(heading(en.home.classicsTitle)).toBeNull();
    expect(hooks.classics).not.toHaveBeenCalled();
  });

  it("treats a page with any real row as real recommendations", () => {
    hooks.recommendations.mockReturnValue(
      succeeded([recipe("Casa Blanca", false), recipe("Abbey Martini", true)]),
    );

    renderRow();

    expect(heading(en.home.recommendedForYou)).not.toBeNull();
    expect(hooks.classics).not.toHaveBeenCalled();
  });

  it("shows only the skeleton while recommendations load, with no classics flash", () => {
    hooks.recommendations.mockReturnValue(pending());

    renderRow();

    expect(screen.getByText(en.home.recommendedForYou)).toBeTruthy();
    expect(heading(en.home.classicsTitle)).toBeNull();
    expect(hooks.classics).not.toHaveBeenCalled();
  });

  it("renders nothing, and no classics, when recommendations fail", () => {
    hooks.recommendations.mockReturnValue(failed(new Error("offline")));

    const onSessionError = renderRow();

    expect(heading(en.home.classicsTitle)).toBeNull();
    expect(heading(en.home.recommendedForYou)).toBeNull();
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

    expect(heading(en.home.classicsTitle)).toBeNull();
    expect(heading(en.home.recommendedForYou)).toBeNull();
    expect(screen.queryByText("A1")).toBeNull();
  });

  it("renders nothing when the classics fetch fails", () => {
    hooks.recommendations.mockReturnValue(succeeded([]));
    hooks.classics.mockReturnValue(failed(new Error("offline")));

    renderRow();

    expect(heading(en.home.classicsTitle)).toBeNull();
  });
});
