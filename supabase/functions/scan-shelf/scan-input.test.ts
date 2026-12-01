import { describe, expect, it } from "vitest";
import {
  BOTTLE_TOOL_NAME,
  checkImage,
  MAX_IMAGE_BYTES,
  MAX_REPORTED_BOTTLES,
  MAX_REQUEST_BYTES,
  MAX_SEEN_LENGTH,
  parseBottleReport,
  requestTooLarge,
  type BottleMessage,
} from "./scan-input";

const base64Of = (bytes: readonly number[]): string => btoa(String.fromCharCode(...bytes));
const JPEG_START = [0xff, 0xd8, 0xff, 0xe0];
const PNG_START = [0x89, 0x50, 0x4e, 0x47];

// covers: spec 0074 AC-12
describe("checkImage", () => {
  it("accepts a JPEG", () => {
    const image = base64Of([...JPEG_START, 1, 2, 3]);
    expect(checkImage(image)).toEqual({ ok: true, base64: image });
  });

  it("refuses a missing or non string image", () => {
    expect(checkImage(undefined)).toEqual({ ok: false, problem: "missing" });
    expect(checkImage("")).toEqual({ ok: false, problem: "missing" });
    expect(checkImage(42)).toEqual({ ok: false, problem: "missing" });
  });

  it("refuses text that is not base64", () => {
    expect(checkImage("not base64!!")).toEqual({ ok: false, problem: "not_base64" });
  });

  it("refuses a PNG", () => {
    expect(checkImage(base64Of(PNG_START))).toEqual({ ok: false, problem: "not_jpeg" });
  });

  it("refuses an image over 5 MB once decoded", () => {
    const bytes = new Uint8Array(MAX_IMAGE_BYTES + 1);
    bytes.set(JPEG_START);
    const image = Buffer.from(bytes).toString("base64");
    expect(checkImage(image)).toEqual({ ok: false, problem: "too_large" });
  });

  it("accepts exactly 5 MB", () => {
    const bytes = new Uint8Array(MAX_IMAGE_BYTES);
    bytes.set(JPEG_START);
    expect(checkImage(Buffer.from(bytes).toString("base64")).ok).toBe(true);
  });
});

describe("requestTooLarge", () => {
  it("refuses a declared body over 7.5 MB and allows a missing header", () => {
    expect(requestTooLarge(String(MAX_REQUEST_BYTES + 1))).toBe(true);
    expect(requestTooLarge(String(MAX_REQUEST_BYTES))).toBe(false);
    expect(requestTooLarge(null)).toBe(false);
  });
});

const toolMessage = (input: unknown, name = BOTTLE_TOOL_NAME): BottleMessage => ({
  stop_reason: "tool_use",
  content: [{ type: "tool_use", name, input }],
});

// covers: spec 0074 AC-8 (bad model output counts as a failed attempt)
describe("parseBottleReport", () => {
  it("reads the bottles, trimming text and blanking an empty pick", () => {
    const report = parseBottleReport(
      toolMessage({
        bottles: [
          { seen: "  Tanqueray ", catalogName: " Gin ", confident: true },
          { seen: "Odd", catalogName: "  ", confident: false },
        ],
      }),
    );
    expect(report).toEqual({
      ok: true,
      bottles: [
        { seen: "Tanqueray", catalogName: "Gin", confident: true },
        { seen: "Odd", catalogName: null, confident: false },
      ],
    });
  });

  it("accepts an empty list", () => {
    expect(parseBottleReport(toolMessage({ bottles: [] }))).toEqual({ ok: true, bottles: [] });
  });

  it("caps label text and the number of bottles", () => {
    const long = "x".repeat(MAX_SEEN_LENGTH + 20);
    const bottles = Array.from({ length: MAX_REPORTED_BOTTLES + 5 }, () => ({
      seen: long,
      catalogName: null,
      confident: false,
    }));
    const report = parseBottleReport(toolMessage({ bottles }));
    expect(report.ok && report.bottles).toHaveLength(MAX_REPORTED_BOTTLES);
    expect(report.ok && report.bottles[0]?.seen).toHaveLength(MAX_SEEN_LENGTH);
  });

  it("fails with no tool call, a cut off reply, or the wrong tool", () => {
    expect(parseBottleReport({ stop_reason: "end_turn", content: [{ type: "text" }] }).ok).toBe(
      false,
    );
    expect(parseBottleReport({ stop_reason: "tool_use", content: [{ type: "text" }] })).toEqual({
      ok: false,
      reason: "no_tool_call",
    });
    expect(parseBottleReport(toolMessage({ bottles: [] }, "other")).ok).toBe(false);
  });

  it("fails when any bottle breaks the schema", () => {
    expect(
      parseBottleReport(toolMessage({ bottles: [{ seen: "A", catalogName: 3, confident: true }] })),
    ).toEqual({ ok: false, reason: "bad_bottle" });
    expect(parseBottleReport(toolMessage({ bottles: "none" }))).toEqual({
      ok: false,
      reason: "bad_bottles",
    });
  });
});
