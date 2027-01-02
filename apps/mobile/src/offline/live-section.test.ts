// @vitest-environment jsdom
import { act, createElement, useEffect, useState, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

// Spec 0114 AC-8: live sections hide offline without losing what you typed.
// `View` becomes a div that records its display, so the DOM shows both
// whether the section is mounted and whether it is hidden.
vi.mock("react-native", () => ({
  View: ({ style, children }: { style?: { display?: string }; children?: ReactNode }) =>
    createElement("div", { "data-section": style?.display ?? "shown" }, children),
}));

const { LiveSection } = await import("./live-section");
// createElement takes children as its third argument, so children is optional here.
const Section = LiveSection as (props: { online: boolean; children?: ReactNode }) => ReactNode;

interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];

/** Stands in for the note or comment box: a draft in local state. */
const input: { type: (text: string) => void } = { type: () => {} };
function Draft() {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    input.type = setDraft;
  }, []);
  return createElement("p", { "data-draft": "" }, draft);
}

function mount() {
  const container = document.createElement("div");
  const root = createRoot(container);
  roots.push(root);
  const render = (online: boolean) =>
    act(() => root.render(createElement(Section, { online }, createElement(Draft))));
  const section = () => container.querySelector("[data-section]")?.getAttribute("data-section");
  const draft = () => container.querySelector("[data-draft]")?.textContent;
  return { render, section, draft };
}

afterEach(() => {
  roots.splice(0).forEach((root) => act(() => root.unmount()));
});

describe("LiveSection (spec 0114 AC-8)", () => {
  it("shows the section online", () => {
    const screen = mount();
    screen.render(true);
    expect(screen.section()).toBe("shown");
  });

  it("keeps a typed draft through a signal drop and back", () => {
    const screen = mount();
    screen.render(true);
    act(() => input.type("Less sugar next time"));

    screen.render(false);
    expect(screen.section()).toBe("none");
    expect(screen.draft()).toBe("Less sugar next time");

    screen.render(true);
    expect(screen.section()).toBe("shown");
    expect(screen.draft()).toBe("Less sugar next time");
  });

  it("mounts nothing on a screen opened offline, then shows once online", () => {
    const screen = mount();
    screen.render(false);
    expect(screen.section()).toBeUndefined();
    expect(screen.draft()).toBeUndefined();

    screen.render(true);
    expect(screen.section()).toBe("shown");
  });
});
