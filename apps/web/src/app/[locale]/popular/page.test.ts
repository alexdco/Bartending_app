// @vitest-environment jsdom
import { createElement, type ComponentProps, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../../../messages/en.json";

// Spec 0010 AC-2 on the /popular index (spec 0011): with tagged regions it
// sends the visitor to the first one; with none it shows the empty state.
// Old ?region= links move permanently to the slugged route. The real slug
// helpers and English messages run; the region fetch and router are mocked.

vi.mock("next-intl/server", () => ({
  getLocale: async () => "en",
  getTranslations: async (namespace: string) =>
    createTranslator({ locale: "en", messages: en, namespace: namespace as "popular" }),
}));

const navigation = vi.hoisted(() => ({
  redirect: vi.fn((target: { href: string }) => {
    throw new Error(`REDIRECT ${target.href}`);
  }),
  permanentRedirect: vi.fn((target: { href: string }) => {
    throw new Error(`PERMANENT ${target.href}`);
  }),
}));
vi.mock("@/i18n/navigation", () => ({
  redirect: navigation.redirect,
  permanentRedirect: navigation.permanentRedirect,
  Link: ({ href, children }: { href: string; children: ReactNode }) =>
    createElement("a", { href }, children),
}));
vi.mock("@/lib/supabase-public", () => ({ supabasePublic: {} }));
vi.mock("@/components/back-button", () => ({ BackButton: () => null }));

const data = vi.hoisted(() => ({ regions: [] as string[], error: null as Error | null }));
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  listPopularRegions: async () => {
    if (data.error) throw data.error;
    return data.regions;
  },
}));

const { default: PopularPage } = await import("./page");

const visit = (region?: string) =>
  PopularPage({ searchParams: Promise.resolve(region === undefined ? {} : { region }) });

beforeEach(() => {
  data.regions = ["American", "Asian", "International/Global", "Italian"];
  data.error = null;
  navigation.redirect.mockClear();
  navigation.permanentRedirect.mockClear();
});

afterEach(cleanup);

describe("/popular", () => {
  it("sends the visitor to the first tagged region (AC-1, AC-2)", async () => {
    await expect(visit()).rejects.toThrow("REDIRECT /popular/american");

    expect(navigation.redirect).toHaveBeenCalledWith({ href: "/popular/american", locale: "en" });
  });

  it("moves an old ?region= link permanently to its slugged route", async () => {
    await expect(visit("International/Global")).rejects.toThrow(
      "PERMANENT /popular/international-global",
    );
  });

  it("falls back to the first region when ?region= names an untagged region (AC-2)", async () => {
    await expect(visit("Atlantis")).rejects.toThrow("REDIRECT /popular/american");

    expect(navigation.permanentRedirect).not.toHaveBeenCalled();
  });

  it("shows the empty state, not an error, when no region has a tagged recipe (AC-2)", async () => {
    data.regions = [];

    const page = await visit();
    render(
      createElement(
        NextIntlClientProvider,
        { locale: "en", messages: en } as ComponentProps<typeof NextIntlClientProvider>,
        page,
      ),
    );

    expect(screen.getByRole("heading", { level: 1, name: en.popular.title })).toBeTruthy();
    expect(screen.getByText(en.popular.emptyTitle)).toBeTruthy();
    expect(screen.getByRole("link", { name: en.popular.browseAll }).getAttribute("href")).toBe(
      "/search",
    );
    expect(navigation.redirect).not.toHaveBeenCalled();
  });

  it("lets a failed region list query reach the error boundary (AC-5)", async () => {
    data.error = new Error("fetch failed");

    await expect(visit()).rejects.toThrow("fetch failed");
  });
});
