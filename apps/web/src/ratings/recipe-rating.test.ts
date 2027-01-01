// @vitest-environment jsdom
import { createElement, type ComponentType, type ReactNode } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";

// Spec 0024: the web rating block on the recipe page. The session and the
// rating hooks are the mocked boundary (the hooks have their own tests), so
// these tests check what a guest and a signed in user see, hear, and can do.
// StarRating is real.

const hooks = vi.hoisted(() => ({
  session: { isLinked: false, isLoading: false },
  summary: { data: undefined as { average: number | null; count: number } | undefined },
  mine: { data: undefined as number | null | undefined },
  mineEnabled: [] as boolean[],
  submit: { mutate: vi.fn(), isPending: false },
}));
vi.mock("@/auth/use-session", () => ({ useSession: () => hooks.session }));
vi.mock("./use-ratings", () => ({
  useRatingSummary: () => hooks.summary,
  useMyRating: (_recipeId: string, enabled: boolean) => {
    hooks.mineEnabled.push(enabled);
    return hooks.mine;
  },
}));
vi.mock("./use-rating-mutations", () => ({ useSubmitRating: () => hooks.submit }));
vi.mock("@/i18n/navigation", () => ({
  Link: ({
    href,
    children,
    className,
  }: {
    href: string;
    children: ReactNode;
    className?: string;
  }) => createElement("a", { href, className }, children),
}));

const { RecipeRating } = await import("./recipe-rating");

const IntlProvider = NextIntlClientProvider as ComponentType<{
  locale: string;
  messages: typeof en;
  children?: ReactNode;
}>;

const renderRating = (locale = "en") =>
  render(
    createElement(
      IntlProvider,
      { locale, messages: en },
      createElement(RecipeRating, { recipeId: "recipe-1" }),
    ),
  );

const signedIn = () => {
  hooks.session = { isLinked: true, isLoading: false };
};

beforeEach(() => {
  hooks.session = { isLinked: false, isLoading: false };
  hooks.summary = { data: { average: null, count: 0 } };
  hooks.mine = { data: undefined };
  hooks.mineEnabled = [];
  hooks.submit = { mutate: vi.fn(), isPending: false };
});

afterEach(() => {
  cleanup();
});

describe("RecipeRating summary", () => {
  it("shows the neutral no ratings state for an unrated recipe, with no stars (AC-5)", () => {
    renderRating();

    expect(screen.getByText(en.ratings.none)).toBeTruthy();
    expect(screen.queryByRole("img", { name: /out of 5/ })).toBeNull();
    expect(screen.queryByText(/0\.0/)).toBeNull();
  });

  it("shows the neutral state before the summary has loaded (AC-5)", () => {
    hooks.summary = { data: undefined };

    renderRating();

    expect(screen.getByText(en.ratings.none)).toBeTruthy();
  });

  it("announces the average and count to a guest as one sentence (AC-4)", () => {
    hooks.summary = { data: { average: 4.1666, count: 3 } };

    renderRating();

    expect(screen.getByRole("img", { name: "Rated 4.2 out of 5 from 3 ratings" })).toBeTruthy();
    expect(screen.getByText("4.2 (3 ratings)")).toBeTruthy();
  });

  it("uses the singular for one rating (AC-4)", () => {
    hooks.summary = { data: { average: 5, count: 1 } };

    renderRating();

    expect(screen.getByRole("img", { name: "Rated 5.0 out of 5 from 1 rating" })).toBeTruthy();
  });

  it("shows the same average and count to a signed in user (AC-4)", () => {
    signedIn();
    hooks.summary = { data: { average: 3.5, count: 2 } };

    renderRating();

    expect(screen.getByRole("img", { name: "Rated 3.5 out of 5 from 2 ratings" })).toBeTruthy();
  });
});

describe("RecipeRating for a guest", () => {
  it("offers a sign in link instead of the star picker (AC-3)", () => {
    renderRating();

    const link = screen.getByRole("link", { name: "Sign in" });
    expect(link.getAttribute("href")).toBe("/account");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  it("never asks for a guest's own rating (AC-3)", () => {
    renderRating();

    expect(hooks.mineEnabled.every((enabled) => enabled === false)).toBe(true);
  });

  it("shows neither the picker nor the sign in prompt while the session is loading", () => {
    hooks.session = { isLinked: false, isLoading: true };

    renderRating();

    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

describe("RecipeRating for a signed in user", () => {
  it("shows a five star picker with no sign in prompt (AC-1)", () => {
    signedIn();

    renderRating();

    expect(screen.getByRole("radiogroup", { name: "Rating" })).toBeTruthy();
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(hooks.mineEnabled.at(-1)).toBe(true);
  });

  it("names each star for screen readers", () => {
    signedIn();

    renderRating();

    expect(screen.getByRole("radio", { name: "Rate 1 star" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Rate 5 stars" })).toBeTruthy();
  });

  it("pre selects the user's own rating (AC-4)", () => {
    signedIn();
    hooks.mine = { data: 4 };

    renderRating();

    const checked = screen
      .getAllByRole("radio")
      .filter((r) => r.getAttribute("aria-checked") === "true");
    expect(checked.map((r) => r.getAttribute("aria-label"))).toEqual(["Rate 4 stars"]);
  });

  it("selects nothing when the user has not rated yet", () => {
    signedIn();
    hooks.mine = { data: null };

    renderRating();

    const checked = screen
      .getAllByRole("radio")
      .filter((r) => r.getAttribute("aria-checked") === "true");
    expect(checked).toHaveLength(0);
  });

  it("submits the clicked score (AC-1)", async () => {
    signedIn();
    const user = userEvent.setup();
    renderRating();

    await user.click(screen.getByRole("radio", { name: "Rate 3 stars" }));

    expect(hooks.submit.mutate).toHaveBeenCalledWith({ score: 3 });
  });

  it("submits a changed score over an existing one (AC-2)", async () => {
    signedIn();
    hooks.mine = { data: 5 };
    const user = userEvent.setup();
    renderRating();

    await user.click(screen.getByRole("radio", { name: "Rate 2 stars" }));

    expect(hooks.submit.mutate).toHaveBeenCalledTimes(1);
    expect(hooks.submit.mutate).toHaveBeenCalledWith({ score: 2 });
  });

  it("can be rated from the keyboard", async () => {
    signedIn();
    const user = userEvent.setup();
    renderRating();

    screen.getByRole("radio", { name: "Rate 4 stars" }).focus();
    await user.keyboard("{Enter}");

    expect(hooks.submit.mutate).toHaveBeenCalledWith({ score: 4 });
  });

  it("turns the stars into a read only display while a save is in flight, so a second score cannot be sent", () => {
    signedIn();
    hooks.mine = { data: 3 };
    hooks.submit = { mutate: vi.fn(), isPending: true };

    renderRating();

    expect(screen.queryAllByRole("radio")).toHaveLength(0);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getByRole("img", { name: en.ratings.rating })).toBeTruthy();
  });

  it("marks the picker and the sign in prompt to hide in mocktails only mode (spec 0063 AC-12)", () => {
    signedIn();
    hooks.summary = { data: { average: 4, count: 2 } };

    const { container } = renderRating();

    const hidden = container.querySelector('[data-mocktails="hide"]');
    expect(hidden?.querySelector('[role="radiogroup"]')).toBeTruthy();
    expect(
      screen.getByRole("img", { name: /out of 5/ }).closest('[data-mocktails="hide"]'),
    ).toBeNull();
  });
});
