import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { UNSET_USER_GEAR, type GearResult, type UserGear, type UserGearPatch } from "./gear";
import { createGearSaveQueue, type GearSaveQueueOptions } from "./gearSaveQueue";

const base: UserGear = { ...UNSET_USER_GEAR, tools: [], updatedAt: "t0" };
const withTools = (tools: UserGear["tools"]): UserGear => ({ ...base, tools });

/** A save whose calls resolve only when the test says so. */
function controlledSave() {
  const calls: { patch: UserGearPatch; resolve: (r: GearResult<UserGear>) => void }[] = [];
  const save = vi.fn(
    (patch: UserGearPatch) =>
      new Promise<GearResult<UserGear>>((resolve) => {
        calls.push({ patch, resolve });
      }),
  );
  return { save, calls };
}

function setup(save: GearSaveQueueOptions["save"]) {
  const onSaved = vi.fn();
  const onFailed = vi.fn();
  const queue = createGearSaveQueue({ save, onSaved, onFailed });
  return { queue, onSaved, onFailed };
}

const ok = (gear: UserGear): GearResult<UserGear> => ({ ok: true, value: gear });
const fail: GearResult<UserGear> = { ok: false, error: "unknown" };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("createGearSaveQueue (spec 0075 AC-18)", () => {
  it("debounces ticks into one upsert of the latest state", async () => {
    const { save, calls } = controlledSave();
    const { queue, onSaved } = setup(save);

    queue.change(base, withTools(["shaker"]));
    vi.advanceTimersByTime(300);
    queue.change(withTools(["shaker"]), withTools(["shaker", "mixing_glass"]));
    vi.advanceTimersByTime(300);
    queue.change(
      withTools(["shaker", "mixing_glass"]),
      withTools(["shaker", "mixing_glass", "blender"]),
    );
    vi.advanceTimersByTime(599);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);

    expect(save).toHaveBeenCalledTimes(1);
    expect(calls[0]?.patch).toEqual({
      tools: ["shaker", "mixing_glass", "blender"],
      glassFamilies: null,
      onlyMyGear: false,
    });
    const saved = { ...withTools(["shaker", "mixing_glass", "blender"]), updatedAt: "t1" };
    calls[0]?.resolve(ok(saved));
    await vi.runAllTimersAsync();
    expect(onSaved).toHaveBeenCalledWith(saved, base);
  });

  it("sends the toggle at once", () => {
    const { save } = controlledSave();
    const { queue } = setup(save);
    queue.change(base, { ...base, onlyMyGear: true }, { immediate: true });
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("keeps one save in flight and sends the newest state after it", async () => {
    const { save, calls } = controlledSave();
    const { queue, onSaved } = setup(save);

    queue.change(base, { ...base, onlyMyGear: true }, { immediate: true });
    queue.change({ ...base, onlyMyGear: true }, base, { immediate: true });
    queue.change(base, { ...base, onlyMyGear: true }, { immediate: true });
    expect(save).toHaveBeenCalledTimes(1);

    calls[0]?.resolve(ok({ ...base, onlyMyGear: true, updatedAt: "t1" }));
    await vi.runAllTimersAsync();
    expect(onSaved).not.toHaveBeenCalled();
    expect(save).toHaveBeenCalledTimes(2);
    expect(calls[1]?.patch.onlyMyGear).toBe(true);

    calls[1]?.resolve(ok({ ...base, onlyMyGear: true, updatedAt: "t2" }));
    await vi.runAllTimersAsync();
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onSaved).toHaveBeenCalledWith({ ...base, onlyMyGear: true, updatedAt: "t2" }, base);
  });

  it("rolls back to the last confirmed state, never an older one", async () => {
    const { save, calls } = controlledSave();
    const { queue, onFailed, onSaved } = setup(save);

    queue.change(base, withTools(["shaker"]), { immediate: true });
    queue.change(withTools(["shaker"]), withTools(["shaker", "blender"]), { immediate: true });
    const confirmed = { ...withTools(["shaker"]), updatedAt: "t1" };
    calls[0]?.resolve(ok(confirmed));
    await vi.runAllTimersAsync();
    calls[1]?.resolve(fail);
    await vi.runAllTimersAsync();

    expect(onSaved).not.toHaveBeenCalled();
    expect(onFailed).toHaveBeenCalledWith(confirmed, "unknown");
    expect(queue.failed()).toBe(true);
  });

  it("rolls back to the state before the change when the first save fails", async () => {
    const { queue, onFailed } = setup(() => Promise.resolve(fail));
    const listener = vi.fn();
    queue.subscribe(listener);

    queue.change(base, withTools(["blender"]));
    await vi.runAllTimersAsync();

    expect(onFailed).toHaveBeenCalledWith(base, "unknown");
    expect(listener).toHaveBeenCalled();

    queue.change(base, withTools(["shaker"]));
    expect(queue.failed()).toBe(false);
  });

  it("does not roll back a failed save that a newer change supersedes", async () => {
    const { save, calls } = controlledSave();
    const { queue, onFailed, onSaved } = setup(save);

    queue.change(base, withTools(["shaker"]), { immediate: true });
    queue.change(withTools(["shaker"]), withTools(["blender"]));
    calls[0]?.resolve(fail);
    await vi.advanceTimersByTimeAsync(0);
    expect(onFailed).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(600);
    expect(calls[1]?.patch.tools).toEqual(["blender"]);
    calls[1]?.resolve(ok({ ...withTools(["blender"]), updatedAt: "t1" }));
    await vi.runAllTimersAsync();
    expect(onFailed).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("treats a thrown save as a failure", async () => {
    const { queue, onFailed } = setup(() => Promise.reject(new Error("offline")));
    queue.change(base, withTools(["shaker"]), { immediate: true });
    await vi.runAllTimersAsync();
    expect(onFailed).toHaveBeenCalledWith(base, "unknown");
  });

  it("sends nothing after dispose", () => {
    const save = vi.fn(() => Promise.resolve(ok(base)));
    const { queue } = setup(save);
    queue.change(base, withTools(["shaker"]));
    queue.dispose();
    vi.advanceTimersByTime(1000);
    expect(save).not.toHaveBeenCalled();
  });
});
