import { describe, expect, it, vi } from "vitest";

import { createOfflineReporter } from "./report-offline-error";

// Spec 0114 AC-14: one report per kind per app session.
describe("createOfflineReporter (spec 0114 AC-14)", () => {
  it("reports the first failure of a kind with its error", () => {
    const sink = vi.fn();
    const report = createOfflineReporter(sink);
    const error = new Error("disk full");

    report("persist-write", error);

    expect(sink).toHaveBeenCalledWith("persist-write", error);
  });

  it("reports a kind only once, however often it fails", () => {
    const sink = vi.fn();
    const report = createOfflineReporter(sink);

    report("persist-write", new Error("one"));
    report("persist-write", new Error("two"));
    report("persist-write", new Error("three"));

    expect(sink).toHaveBeenCalledTimes(1);
  });

  it("reports each kind separately", () => {
    const sink = vi.fn();
    const report = createOfflineReporter(sink);

    report("persist-read", "a");
    report("persist-write", "b");
    report("prefetch", "c");
    report("prefetch", "d");

    expect(sink.mock.calls.map(([kind]) => kind)).toEqual([
      "persist-read",
      "persist-write",
      "prefetch",
    ]);
  });

  it("gives each reporter its own memory, as a relaunch would", () => {
    const sink = vi.fn();
    createOfflineReporter(sink)("prefetch", "first session");
    createOfflineReporter(sink)("prefetch", "second session");

    expect(sink).toHaveBeenCalledTimes(2);
  });

  it("logs through console.error by default, tagged with the kind", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const error = new Error("corrupt");

    createOfflineReporter()("persist-read", error);

    expect(spy).toHaveBeenCalledWith("[offline] persist-read failed", error);
    spy.mockRestore();
  });
});
