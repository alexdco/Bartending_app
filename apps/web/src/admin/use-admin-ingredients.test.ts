// @vitest-environment jsdom
import { createElement, type ReactNode } from "react";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Spec 0107 AC-13: a price tier save made offline fails at once with the
// `network` reason (so the row reverts and shows the inline error), and is
// never paused and replayed on reconnect. The Supabase call is the mocked
// boundary; the query cache is real.

const setIngredientPriceTier = vi.fn();
vi.mock("@bartendingapp/shared", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@bartendingapp/shared")>()),
  setIngredientPriceTier: (...args: unknown[]) => setIngredientPriceTier(...args),
}));
vi.mock("@/lib/supabase", () => ({ supabase: { tag: "web-client" } }));

const { useSetIngredientPriceTier } = await import("./use-admin-ingredients");

const setBrowserOnline = (online: boolean) => {
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
  onlineManager.setOnline(online);
};

const renderSave = () => {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) =>
    createElement(QueryClientProvider, { client: queryClient }, children);
  return renderHook(() => useSetIngredientPriceTier("i-gin"), { wrapper });
};

beforeEach(() => {
  setIngredientPriceTier.mockReset();
  setIngredientPriceTier.mockResolvedValue({ ok: true });
});

afterEach(() => {
  cleanup();
  setBrowserOnline(true);
  vi.restoreAllMocks();
});

describe("useSetIngredientPriceTier", () => {
  it("saves through the shared call while online", async () => {
    setBrowserOnline(true);
    const { result } = renderSave();

    await act(() => result.current.mutateAsync("premium"));

    expect(setIngredientPriceTier).toHaveBeenCalledWith({ tag: "web-client" }, "i-gin", "premium");
    await waitFor(() => expect(result.current.data).toEqual({ ok: true }));
  });

  it("fails offline with the network reason instead of pausing", async () => {
    setBrowserOnline(false);
    const { result } = renderSave();

    act(() => result.current.mutate("budget"));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ ok: false, reason: "network" });
    expect(result.current.isPaused).toBe(false);
    expect(setIngredientPriceTier).not.toHaveBeenCalled();
  });

  it("does not replay an offline save once the browser reconnects", async () => {
    setBrowserOnline(false);
    const { result } = renderSave();

    act(() => result.current.mutate("budget"));
    await waitFor(() => expect(result.current.isPending).toBe(false));
    act(() => setBrowserOnline(true));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(setIngredientPriceTier).not.toHaveBeenCalled();
  });
});
