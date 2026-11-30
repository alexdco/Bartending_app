// @vitest-environment jsdom
import { createElement, type ComponentProps } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";

vi.mock("@/analytics/posthog-client", () => ({ track: vi.fn() }));

const { track } = await import("@/analytics/posthog-client");
const { RecipeShareActions } = await import("./recipe-share-actions");

const RECIPE_ID = "b7e87815-6316-4b9e-988c-6b3d4dfb44fe";
const SHARE_URL = `https://example.com/en/recipes/negroni-${RECIPE_ID}`;

type ShareFn = (data: ShareData) => Promise<void>;
type WriteTextFn = (text: string) => Promise<void>;

interface BrowserStubs {
  readonly share?: ShareFn;
  readonly writeText?: WriteTextFn;
}

/** Replaces `navigator.share` and `navigator.clipboard`; a missing stub means the API is absent. */
function stubBrowser({ share, writeText }: BrowserStubs) {
  Object.defineProperty(navigator, "share", { value: share, configurable: true, writable: true });
  Object.defineProperty(navigator, "clipboard", {
    value: writeText ? { writeText } : undefined,
    configurable: true,
    writable: true,
  });
}

/**
 * Renders the icons with the real English strings. `userEvent.setup()` installs
 * its own fake clipboard, so the browser is stubbed after it, never before.
 */
function setup(stubs: BrowserStubs) {
  const user = userEvent.setup();
  stubBrowser(stubs);
  render(
    createElement(
      NextIntlClientProvider,
      // children goes in as the third argument; the cast covers the props type wanting it here.
      { locale: "en", messages: en } as ComponentProps<typeof NextIntlClientProvider>,
      createElement(RecipeShareActions, {
        recipeId: RECIPE_ID,
        recipeName: "Negroni",
        shareUrl: SHARE_URL,
      }),
    ),
  );
  return user;
}

const shareButton = () => screen.getByRole("button", { name: "Share Negroni" });
const printButton = () => screen.getByRole("button", { name: "Print Negroni" });
const status = () => screen.getByRole("status");
const manualField = () => screen.findByRole<HTMLInputElement>("textbox", { name: "Recipe link" });
const blocked = async () => {
  throw new DOMException("blocked", "NotAllowedError");
};

describe("RecipeShareActions", () => {
  beforeEach(() => {
    vi.mocked(track).mockClear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // covers: AC-13
  describe("labels", () => {
    it("names Print and Share after the recipe, in that tab order", () => {
      setup({});

      const labels = screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"));

      expect(labels).toEqual(["Print Negroni", "Share Negroni"]);
    });
  });

  // covers: AC-1, AC-12
  describe("with a native share sheet", () => {
    it("opens the sheet with the recipe name and the canonical URL", async () => {
      const share = vi.fn<ShareFn>(async () => undefined);
      const user = setup({ share });

      await user.click(shareButton());

      expect(share).toHaveBeenCalledExactlyOnceWith({ title: "Negroni", url: SHARE_URL });
    });

    it("tracks recipe_shared with native_sheet once the sheet resolves", async () => {
      const user = setup({ share: async () => undefined });

      await user.click(shareButton());

      expect(track).toHaveBeenCalledExactlyOnceWith("recipe_shared", {
        recipe_id: RECIPE_ID,
        method: "native_sheet",
        platform: "web",
      });
    });

    it("shows no notice after a successful share", async () => {
      const user = setup({ share: async () => undefined });

      await user.click(shareButton());

      expect(status().textContent).toBe("");
    });

    // covers: AC-4
    it("stays silent, uncopied, and untracked when the sheet is dismissed", async () => {
      const writeText = vi.fn<WriteTextFn>(async () => undefined);
      const user = setup({
        share: async () => {
          throw new DOMException("dismissed", "AbortError");
        },
        writeText,
      });

      await user.click(shareButton());

      expect(status().textContent).toBe("");
      expect(writeText).not.toHaveBeenCalled();
      expect(track).not.toHaveBeenCalled();
    });

    // covers: AC-2, AC-12 (the fallback copy after a non abort share error)
    it("falls back to copying, tracked as copy_link, when the sheet fails another way", async () => {
      const writeText = vi.fn<WriteTextFn>(async () => undefined);
      const user = setup({ share: blocked, writeText });

      await user.click(shareButton());

      expect(await screen.findByText("Link copied")).toBeTruthy();
      expect(writeText).toHaveBeenCalledExactlyOnceWith(SHARE_URL);
      expect(track).toHaveBeenCalledExactlyOnceWith("recipe_shared", {
        recipe_id: RECIPE_ID,
        method: "copy_link",
        platform: "web",
      });
    });
  });

  // covers: AC-2, AC-12
  describe("without a native share sheet", () => {
    it("copies the canonical URL and announces Link copied politely", async () => {
      const writeText = vi.fn<WriteTextFn>(async () => undefined);
      const user = setup({ writeText });

      await user.click(shareButton());

      expect(await screen.findByText("Link copied")).toBeTruthy();
      expect(writeText).toHaveBeenCalledExactlyOnceWith(SHARE_URL);
      expect(status().getAttribute("aria-live")).toBe("polite");
    });

    it("tracks recipe_shared with copy_link", async () => {
      const user = setup({ writeText: async () => undefined });

      await user.click(shareButton());
      await screen.findByText("Link copied");

      expect(track).toHaveBeenCalledExactlyOnceWith("recipe_shared", {
        recipe_id: RECIPE_ID,
        method: "copy_link",
        platform: "web",
      });
    });

    // These two click with fireEvent: user event waits on its own setTimeout
    // between pointer steps, and that wait never settles under fake timers.
    const clickShareNow = async () => {
      fireEvent.click(shareButton());
      await act(async () => {}); // settle the clipboard promise without moving the clock
    };

    it("hides Link copied after 3 seconds", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      setup({ writeText: async () => undefined });

      await clickShareNow();
      expect(status().textContent).toBe("Link copied");
      act(() => {
        vi.advanceTimersByTime(2999);
      });
      expect(status().textContent).toBe("Link copied");

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(status().textContent).toBe("");
    });

    it("restarts the 3 second timer on a second click", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      setup({ writeText: async () => undefined });

      await clickShareNow();
      act(() => {
        vi.advanceTimersByTime(2000);
      });
      await clickShareNow();
      act(() => {
        vi.advanceTimersByTime(2000);
      });

      expect(status().textContent).toBe("Link copied");
    });
  });

  // covers: AC-3
  describe("when the clipboard refuses", () => {
    it("shows the manual copy field holding the URL, already selected", async () => {
      const user = setup({ writeText: blocked });

      await user.click(shareButton());
      const field = await manualField();

      expect(screen.getByText("Couldn't copy, here's the link")).toBeTruthy();
      expect(field.value).toBe(SHARE_URL);
      expect(field.readOnly).toBe(true);
      expect([field.selectionStart, field.selectionEnd]).toEqual([0, SHARE_URL.length]);
    });

    it("shows the manual field when there is no clipboard API at all", async () => {
      const user = setup({});

      await user.click(shareButton());

      expect((await manualField()).value).toBe(SHARE_URL);
    });

    it("does not track a share that never copied", async () => {
      const user = setup({ writeText: blocked });

      await user.click(shareButton());
      await manualField();

      expect(track).not.toHaveBeenCalled();
    });

    it("replaces the manual field with Link copied when a later copy works", async () => {
      const writeText = vi
        .fn<WriteTextFn>()
        .mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"))
        .mockResolvedValueOnce(undefined);
      const user = setup({ writeText });

      await user.click(shareButton());
      await manualField();
      await user.click(shareButton());

      expect(await screen.findByText("Link copied")).toBeTruthy();
      expect(screen.queryByRole("textbox", { name: "Recipe link" })).toBeNull();
    });
  });

  // covers: AC-6, AC-12
  describe("print", () => {
    it("opens the print dialog and tracks recipe_printed", async () => {
      const print = vi.spyOn(window, "print").mockImplementation(() => undefined);
      const user = setup({});

      await user.click(printButton());

      expect(print).toHaveBeenCalledOnce();
      expect(track).toHaveBeenCalledExactlyOnceWith("recipe_printed", { recipe_id: RECIPE_ID });
    });
  });
});
