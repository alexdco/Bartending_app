// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BATCH_CALCULATOR_DRAFT_KEY,
  emptyBatchCalculatorDraft,
  type BatchCalculatorDraft,
} from "@bartendingapp/shared";
import { useBatchCalculatorDraft } from "./use-batch-calculator-draft";

// covers: spec 0113 AC-10 on web. The draft is read from localStorage when the
// page opens (a corrupt or unknown version draft opens empty) and saved 300 ms
// after the last change. localStorage and the clock are real jsdom/fake
// boundaries; the draft logic is the real shared code.

const stored: BatchCalculatorDraft = {
  ...emptyBatchCalculatorDraft("row-1"),
  servings: "10",
  rows: [
    {
      rowId: "row-1",
      name: "Gin",
      ingredientId: null,
      customCategory: "spirit",
      amount: "2",
      unit: "oz",
    },
  ],
};

const readStored = (): unknown => {
  const raw = window.localStorage.getItem(BATCH_CALCULATOR_DRAFT_KEY);
  return raw === null ? null : JSON.parse(raw);
};

// The load resolves through a promise: flush it inside act.
const flushLoad = () => act(async () => {});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("useBatchCalculatorDraft (spec 0113 AC-10)", () => {
  it("starts with no draft until storage is read, so the server and first client render agree", () => {
    const { result } = renderHook(() => useBatchCalculatorDraft());

    expect(result.current.draft).toBeNull();
  });

  it("restores the saved draft when the page opens", async () => {
    window.localStorage.setItem(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(stored));

    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft).toEqual(stored);
  });

  it("opens with one empty row when there is no draft", async () => {
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft?.rows).toHaveLength(1);
    expect(result.current.draft?.rows[0]).toMatchObject({ name: "", amount: "", unit: "oz" });
    expect(result.current.draft?.servings).toBe("");
  });

  it.each([
    ["corrupt JSON", "{not json"],
    ["an unknown version", JSON.stringify({ ...stored, version: 2 })],
  ])("discards %s without an error and opens empty", async (_label, raw) => {
    window.localStorage.setItem(BATCH_CALCULATOR_DRAFT_KEY, raw);

    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft?.rows).toHaveLength(1);
    expect(result.current.draft?.rows[0]?.name).toBe("");
    expect(result.current.draft?.servings).toBe("");
  });

  it("opens empty when storage is blocked", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    expect(result.current.draft?.rows).toHaveLength(1);
  });

  it("saves a change 300 ms after it, not before", async () => {
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();
    act(() => vi.advanceTimersByTime(300));

    act(() => result.current.update((draft) => ({ ...draft, servings: "12" })));
    act(() => vi.advanceTimersByTime(299));
    expect(readStored()).toMatchObject({ servings: "" });

    act(() => vi.advanceTimersByTime(1));
    expect(readStored()).toMatchObject({ servings: "12" });
  });

  it("writes only the last of several quick changes", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();
    setItem.mockClear();

    act(() => result.current.update((draft) => ({ ...draft, servings: "1" })));
    act(() => vi.advanceTimersByTime(100));
    act(() => result.current.update((draft) => ({ ...draft, servings: "10" })));
    act(() => vi.advanceTimersByTime(100));
    act(() => result.current.update((draft) => ({ ...draft, servings: "100" })));
    act(() => vi.advanceTimersByTime(300));

    expect(setItem).toHaveBeenCalledTimes(1);
    expect(readStored()).toMatchObject({ servings: "100" });
  });

  it("ignores a change made before the draft is read, so it never clobbers the stored one", async () => {
    window.localStorage.setItem(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(stored));
    const { result } = renderHook(() => useBatchCalculatorDraft());

    act(() => result.current.update((draft) => ({ ...draft, servings: "99" })));
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.draft).toBeNull();
    expect(readStored()).toEqual(stored);

    // Once the read lands, the stored draft wins over the early change.
    await flushLoad();
    expect(result.current.draft).toEqual(stored);
  });

  it("keeps working when saving throws (a full or blocked storage only loses the draft)", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    act(() => result.current.update((draft) => ({ ...draft, servings: "5" })));
    expect(() => act(() => vi.advanceTimersByTime(300))).not.toThrow();

    expect(result.current.draft?.servings).toBe("5");
  });

  it("clears to one empty row and saves that", async () => {
    window.localStorage.setItem(BATCH_CALCULATOR_DRAFT_KEY, JSON.stringify(stored));
    const { result } = renderHook(() => useBatchCalculatorDraft());
    await flushLoad();

    act(() => result.current.clear());
    act(() => vi.advanceTimersByTime(300));

    expect(result.current.draft?.rows).toHaveLength(1);
    expect(result.current.draft?.rows[0]?.rowId).not.toBe("row-1");
    expect(readStored()).toMatchObject({ servings: "", rows: [{ name: "" }] });
  });
});
