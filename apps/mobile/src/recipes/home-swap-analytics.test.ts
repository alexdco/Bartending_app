// @vitest-environment jsdom
import { act, createElement, type ComponentType, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { homeSwapsOpenedStep, type HomeSwapAnalyticsState } from "@bartendingapp/shared";
import { HomeSwapAnalyticsProvider, useHomeSwapAnalytics } from "./home-swap-analytics";

// Spec 0111 AC-11 on mobile: the swap analytics state lives in the recipe
// screen's provider, above the loading branch, so the ingredient list can
// remount (a locale change refetches the recipe) without sending again.
// Mobile resolves its own react-dom, so this renders through it directly.

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];

// Children go in as createElement arguments, so the required prop is loosened here.
const Provider = HomeSwapAnalyticsProvider as ComponentType<{ children?: ReactNode }>;

type Ref = { current: HomeSwapAnalyticsState };
const seen: Ref[] = [];
function Probe() {
  seen.push(useHomeSwapAnalytics());
  return null;
}

function mount(node: ReactNode): Root {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  roots.push(root);
  act(() => root.render(node));
  return root;
}

const screen = (providerKey: string, showList: boolean) =>
  createElement(Provider, { key: providerKey }, showList ? createElement(Probe) : null);

const open = (ref: Ref) => {
  ref.current = homeSwapsOpenedStep(ref.current, {
    line: { ingredientId: "lime-juice", sortOrder: 1 },
    platform: "ios",
  }).state;
  ref.current = { ...ref.current, shownSent: true };
};

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  seen.length = 0;
});

describe("HomeSwapAnalyticsProvider", () => {
  it("keeps what was sent when the list unmounts and mounts again (a locale change)", () => {
    const root = mount(screen("recipe-1", true));
    const first = seen.at(-1)!;
    open(first);
    act(() => root.render(screen("recipe-1", false)));
    act(() => root.render(screen("recipe-1", true)));
    const after = seen.at(-1)!;
    expect(after).toBe(first);
    expect(after.current.shownSent).toBe(true);
    expect(after.current.openedLineKeys.has("1")).toBe(true);
  });

  it("starts fresh for another recipe (the provider is keyed by id)", () => {
    const root = mount(screen("recipe-1", true));
    open(seen.at(-1)!);
    act(() => root.render(screen("recipe-2", true)));
    const next = seen.at(-1)!;
    expect(next.current.shownSent).toBe(false);
    expect(next.current.openedLineKeys.size).toBe(0);
  });

  it("gives each mount its own state outside a provider (web style)", () => {
    const root = mount(createElement(Probe));
    const first = seen.at(-1)!;
    open(first);
    act(() => root.render(null));
    act(() => root.render(createElement(Probe)));
    expect(seen.at(-1)!.current.shownSent).toBe(false);
  });
});
