// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom 19.2.3 (matching its react) without @types/react-dom.
import * as reactDomClient from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0104: the shared close guard. React Navigation is the mocked boundary:
// `usePreventRemove` is recorded per render, so a test can fire the close the
// way the navigator does and see what the guard did. `Alert` is the prompt.

type PreventCallback = (event: { data: { action: { type: string } } }) => void;

const nav = vi.hoisted(() => ({
  renders: [] as { prevent: boolean; callback: PreventCallback }[],
  dispatch: vi.fn(),
  alert: vi.fn(),
}));

vi.mock("expo-router", () => ({ useNavigation: () => ({ dispatch: nav.dispatch }) }));
vi.mock("expo-router/react-navigation", () => ({
  usePreventRemove: (prevent: boolean, callback: PreventCallback) => {
    nav.renders.push({ prevent, callback });
  },
}));
vi.mock("react-native", () => ({ Alert: { alert: nav.alert } }));

const { useCloseGuard } = await import("./use-close-guard");

type Guard = ReturnType<typeof useCloseGuard>;
interface TestRoot {
  render(node: ReactNode): void;
  unmount(): void;
}
const { createRoot } = reactDomClient as { createRoot: (container: Element) => TestRoot };

const PROMPT = { title: "Discard your changes?", keep: "Keep editing", discard: "Discard" };
const ACTION = { type: "GO_BACK" };

let root: TestRoot | null = null;

function renderGuard(state: { busy: boolean; dirty: boolean }): { readonly current: () => Guard } {
  let latest: Guard | null = null;
  function Probe() {
    latest = useCloseGuard({ ...state, prompt: PROMPT });
    return null;
  }
  root = createRoot(document.createElement("div"));
  act(() => root?.render(createElement(Probe)));
  return {
    current: () => {
      if (latest === null) throw new Error("the hook has not rendered");
      return latest;
    },
  };
}

const lastRender = () => {
  const render = nav.renders.at(-1);
  if (!render) throw new Error("usePreventRemove never ran");
  return render;
};

/** What the navigator does on a close it has to check: call back if prevented. */
const tryToClose = () => {
  const { prevent, callback } = lastRender();
  if (prevent) callback({ data: { action: ACTION } });
};

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  nav.renders.length = 0;
  nav.dispatch.mockReset();
  nav.alert.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
});

describe("useCloseGuard", () => {
  it("lets an untouched screen close (AC-4)", () => {
    renderGuard({ busy: false, dirty: false });
    expect(lastRender().prevent).toBe(false);
  });

  it("asks before throwing work away, and Discard finishes the close (AC-5, AC-6)", () => {
    renderGuard({ busy: false, dirty: true });
    tryToClose();

    expect(nav.alert).toHaveBeenCalledOnce();
    const [title, , buttons] = nav.alert.mock.calls[0] as [
      string,
      undefined,
      { text: string; style: string; onPress?: () => void }[],
    ];
    expect(title).toBe(PROMPT.title);
    expect(buttons.map((button) => [button.text, button.style])).toEqual([
      ["Keep editing", "cancel"],
      ["Discard", "destructive"],
    ]);
    expect(nav.dispatch).not.toHaveBeenCalled();

    buttons[1]?.onPress?.();
    expect(nav.dispatch).toHaveBeenCalledWith(ACTION);
  });

  it("eats the close with no prompt while a request runs (AC-7)", () => {
    renderGuard({ busy: true, dirty: true });
    tryToClose();

    expect(lastRender().prevent).toBe(true);
    expect(nav.alert).not.toHaveBeenCalled();
    expect(nav.dispatch).not.toHaveBeenCalled();
  });

  it("runs a deliberate exit only after the guard has stood down (AC-8, AC-9)", () => {
    const guard = renderGuard({ busy: false, dirty: true });
    expect(lastRender().prevent).toBe(true);

    // The exit closes the screen, as router.back() would: at that moment the
    // navigator checks the latest usePreventRemove value.
    let preventWhenLeaving: boolean | null = null;
    act(() =>
      guard.current().leave(() => {
        preventWhenLeaving = lastRender().prevent;
        tryToClose();
      }),
    );

    expect(preventWhenLeaving).toBe(false);
    expect(nav.alert).not.toHaveBeenCalled();
  });
});
