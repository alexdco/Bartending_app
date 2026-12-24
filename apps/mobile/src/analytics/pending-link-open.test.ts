import { describe, expect, it, vi } from "vitest";

import { createPendingLinkOpen } from "./pending-link-open";

const ID_A = "0b9f3c1e-6a2d-4c8e-9f10-1a2b3c4d5e6f";
const ID_B = "1c0a4d2f-7b3e-4d9f-8a21-2b3c4d5e6f70";

function setup(started: boolean) {
  const state = { started };
  const send = vi.fn();
  const store = createPendingLinkOpen({
    isStarted: () => state.started,
    send,
    platform: "android",
  });
  return { state, send, store };
}

describe("pending link open (spec 0105 AC-11)", () => {
  it("sends once and clears when analytics is started", () => {
    const { send, store } = setup(true);
    store.note(ID_A);
    store.flush();
    store.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("recipe_link_opened", {
      recipe_id: ID_A,
      platform: "android",
    });
  });

  it("keeps the link until analytics starts (age confirmed later)", () => {
    const { state, send, store } = setup(false);
    store.note(ID_A);
    store.flush();
    expect(send).not.toHaveBeenCalled();
    state.started = true;
    store.flush();
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("lets a newer link replace one not sent yet", () => {
    const { state, send, store } = setup(false);
    store.note(ID_A);
    store.note(ID_B);
    state.started = true;
    store.flush();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][1]).toEqual({ recipe_id: ID_B, platform: "android" });
  });

  it("sends nothing when no link was noted", () => {
    const { send, store } = setup(true);
    store.flush();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends one event per link open", () => {
    const { send, store } = setup(true);
    store.note(ID_A);
    store.flush();
    store.note(ID_B);
    store.flush();
    expect(send).toHaveBeenCalledTimes(2);
  });
});
