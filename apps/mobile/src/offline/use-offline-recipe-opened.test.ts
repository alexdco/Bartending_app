// @vitest-environment jsdom
import { act, createElement } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-15: one `offline_recipe_opened` per recipe screen open, only
// when the first render with recipe data happens offline. PostHog's `track`
// is the mocked boundary; the event builder and the keep set are real.

const platform = vi.hoisted(() => ({ OS: "android" as string }));
vi.mock("react-native", () => ({ Platform: platform }));
const track = vi.hoisted(() => vi.fn());
vi.mock("@/analytics/posthog-client", () => ({ track }));

const { useOfflineRecipeOpened } = await import("./use-offline-recipe-opened");
const { setKeepSetFavoriteIds, setKeepSetRecentIds } = await import("./keep-set");

interface Root {
  render(node: unknown): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Input = Parameters<typeof useOfflineRecipeOpened>[0];
const roots: Root[] = [];
/** Renders the hook with `input`; `rerender` feeds it new props on the same mount. */
function mount(input: Input) {
  const Probe = (props: Input) => {
    useOfflineRecipeOpened(props);
    return null;
  };
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() => root.render(createElement(Probe, input)));
  return { rerender: (next: Input) => act(() => root.render(createElement(Probe, next))) };
}

const base: Input = { recipeId: "negroni", hasRecipe: true, online: false, localeFallback: false };

beforeEach(() => {
  track.mockClear();
  platform.OS = "android";
  setKeepSetRecentIds(["negroni"]);
  setKeepSetFavoriteIds(["old-cuban"]);
});

afterEach(() => roots.splice(0).forEach((root) => act(() => root.unmount())));

describe("useOfflineRecipeOpened (spec 0114 AC-15)", () => {
  it("sends one event when the recipe first shows offline, with source recent", () => {
    mount(base);

    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("offline_recipe_opened", {
      recipe_id: "negroni",
      source: "recent",
      locale_fallback: false,
      platform: "android",
    });
  });

  it("reads source favorite for a recipe that is not recently viewed", () => {
    mount({ ...base, recipeId: "old-cuban" });

    expect(track.mock.calls[0]?.[1]).toMatchObject({ recipe_id: "old-cuban", source: "favorite" });
  });

  it("reports locale_fallback when the copy is in another locale", () => {
    mount({ ...base, localeFallback: true });

    expect(track.mock.calls[0]?.[1]).toMatchObject({ locale_fallback: true });
  });

  it("reports the iOS platform on iOS", () => {
    platform.OS = "ios";

    mount(base);

    expect(track.mock.calls[0]?.[1]).toMatchObject({ platform: "ios" });
  });

  it("sends nothing when the recipe first shows online", () => {
    mount({ ...base, online: true });

    expect(track).not.toHaveBeenCalled();
  });

  it("sends nothing when the app goes offline while the recipe is already open", () => {
    const { rerender } = mount({ ...base, online: true });

    rerender({ ...base, online: false });

    expect(track).not.toHaveBeenCalled();
  });

  it("waits for the recipe data, then decides at that first render", () => {
    const { rerender } = mount({ ...base, hasRecipe: false });
    expect(track).not.toHaveBeenCalled();

    rerender(base);

    expect(track).toHaveBeenCalledTimes(1);
  });

  it("sends only once per screen open, whatever re-renders follow", () => {
    const { rerender } = mount(base);

    rerender({ ...base, localeFallback: true });
    rerender({ ...base, online: true });
    rerender(base);

    expect(track).toHaveBeenCalledTimes(1);
  });

  it("sends again for a new screen open", () => {
    mount(base);
    mount(base);

    expect(track).toHaveBeenCalledTimes(2);
  });

  it("sends nothing on a platform that is neither iOS nor Android", () => {
    platform.OS = "web";

    mount(base);

    expect(track).not.toHaveBeenCalled();
  });
});
