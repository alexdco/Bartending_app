import { describe, expect, it } from "vitest";
import { enabledWebProviders } from "./provider-flags";

describe("enabledWebProviders (spec 0044 AC-5)", () => {
  it("keeps Google before Apple on web", () => {
    expect(enabledWebProviders({ google: true, apple: true })).toEqual(["google", "apple"]);
  });

  it("hides a provider whose flag is off", () => {
    expect(enabledWebProviders({ google: true, apple: false })).toEqual(["google"]);
    expect(enabledWebProviders({ google: false, apple: false })).toEqual([]);
  });
});
