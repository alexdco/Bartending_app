// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom without @types/react-dom; Root is typed below.
import { createRoot as untypedCreateRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BATCH_CALCULATOR_DRAFT_KEY,
  emptyBatchCalculatorDraft,
  type BatchCalculatorDraft,
} from "@bartendingapp/shared";

// covers: spec 0113 AC-10 on mobile. The draft is read from AsyncStorage when
// the screen opens (a corrupt or unknown version draft opens empty) and saved
// 300 ms after the last change. AsyncStorage, expo-crypto, and the clock are
// the mocked boundaries; the draft logic is the real shared code.

// Mobile resolves its own React (and react-dom) copy, so hooks render here
// through mobile's react-dom directly (as in use-dismiss-unlock.test.ts).
interface Root {
  render(node: ReactNode): void;
  unmount(): void;
}
const createRoot = untypedCreateRoot as (container: Element) => Root;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const roots: Root[] = [];
function renderHook<T>(hook: () => T) {
  const result = { current: undefined as T };
  const Probe = () => {
    result.current = hook();
    return null;
  };
  const root = createRoot(document.createElement("div"));
  roots.push(root);
  act(() => root.render(createElement(Probe)));
  return { result };
}
const cleanup = () => roots.splice(0).forEach((root) => act(() => root.unmount()));

const storage = new Map<string, string>();
const getItem = vi.fn(async (key: string) => storage.get(key) ?? null);
const setItem = vi.fn(async (key: string, value: string) => {
  storage.set(key, value);
});
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: (key: string) => getItem(key),
    setItem: (key: string, value: string) => setItem(key, value),
  },
}));
let uuid = 0;
vi.mock("expo-crypto", () => ({ randomUUID: () => `uuid-${++uuid}` }));

const { useBatchCalculatorDraft } = await import("./use-batch-calculator-draft");

const stored: BatchCalculatorDraft = {
  ...emptyBatchCalculatorDraft("row-1"),
  servings: "10",
  rows: [
    {
      rowId: "row-1",
      name: "Gin",
      ingredientId: "i-gin",
      customCategory: null,
      amount: "2",
      unit: "oz",
    },
  ],
};

const readStored = (): unknown => {
  const raw = storage.get(BATCH_CALCULATOR_DRAFT_KEY);
  return raw === undefined ? null : JSON.parse(raw);
};

// The load resolves through promises: flush them inside act.
const flushLoad = () => act(async () => {});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  storage.clear();
  getItem.mockClear();
  setItem.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useBatchCalculatorDraft on mobile (spec 0113 AC-10)", () => {
  it("restores the saved draft when the screen opens", async () => {
    storage.set(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(stored));

    const { result } = renderHook(() => useBatchCalculatorDraft());
    expect(result.current.draft).toBeNull();
    await flushLoad();

    expect(getItem).toHaveBeenCalledWith(BATCH_CALCULATOR_DRAFT_KEY);
    expect(result.current.draft).toEqual(stored);
  });

  it("opens with one empty row with a fresh id when there is no draft", async () => {
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft?.rows).toHaveLength(1);
    expect(result.current.draft?.rows[0]).toMatchObject({ name: "", amount: "", unit: "oz" });
    expect(result.current.draft?.rows[0]?.rowId).toMatch(/^uuid-/);
  });

  it.each([
    ["corrupt JSON", "{not json"],
    ["an unknown version", JSON.stringify({ ...stored, version: 2 })],
  ])("discards %s without an error and opens empty", async (_label, raw) => {
    storage.set(BATCH_CALCULATOR_DRAFT_KEY, raw);

    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft?.servings).toBe("");
    expect(result.current.draft?.rows[0]?.name).toBe("");
  });

  it("opens empty when AsyncStorage can't be read", async () => {
    getItem.mockRejectedValueOnce(new Error("disk"));

    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft?.rows).toHaveLength(1);
  });

  it("saves only the last change, 300 ms after it", async () => {
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();
    act(() => vi.advanceTimersByTime(300));
    setItem.mockClear();

    act(() => result.current.update((draft) => ({ ...draft, servings: "1" })));
    act(() => vi.advanceTimersByTime(200));
    act(() => result.current.update((draft) => ({ ...draft, servings: "12" })));
    act(() => vi.advanceTimersByTime(299));
    expect(setItem).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readStored()).toMatchObject({ servings: "12" });
  });

  it("ignores a change made before the draft is read, so it never clobbers the stored one", async () => {
    storage.set(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(stored));
    const { result } = renderHook(() => useBatchCalculatorDraft());

    act(() => result.current.update((draft) => ({ ...draft, servings: "99" })));
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.draft).toBeNull();
    expect(setItem).not.toHaveBeenCalled();

    // Once the read lands, the stored draft wins over the early change.
    await flushLoad();
    expect(result.current.draft).toEqual(stored);
  });

  it("swallows a failed write, so the calculator keeps working", async () => {
    setItem.mockRejectedValue(new Error("full"));
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    act(() => result.current.update((draft) => ({ ...draft, servings: "5" })));
    act(() => vi.advanceTimersByTime(300));
    await flushLoad();

    expect(result.current.draft?.servings).toBe("5");
    setItem.mockReset();
    setItem.mockImplementation(async (key: string, value: string) => {
      storage.set(key, value);
    });
  });

  it("clears to one empty row and saves that", async () => {
    storage.set(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(stored));
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    act(() => result.current.clear());
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.draft?.rows).toHaveLength(1);
    expect(result.current.draft?.rows[0]?.rowId).not.toBe("row-1");
    expect(readStored()).toMatchObject({ servings: "", rows: [{ name: "" }] });
  });
});
