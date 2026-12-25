// Pure request and model output checks for scan-shelf (spec 0074 AC-8, AC-12).
// No npm: or jsr: imports, and structural input types of its own, so the root
// vitest runs it.

/**
 * The largest decoded photo the function accepts. Hand copy of
 * COMMENT_PHOTO_MAX_BYTES in packages/shared/src/commentPhotos.ts (this Deno
 * function can't import packages/shared); change both in the same commit.
 */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Above this `content-length` the body is refused before it is read. */
export const MAX_REQUEST_BYTES = 7.5 * 1024 * 1024;

export const BOTTLE_TOOL_NAME = "report_bottles";

/** The most bottles read from one answer, and the label text cap. */
export const MAX_REPORTED_BOTTLES = 40;
export const MAX_SEEN_LENGTH = 80;

export type ImageProblem = "missing" | "not_base64" | "empty" | "too_large" | "not_jpeg";

export type ImageCheck =
  | { readonly ok: true; readonly base64: string }
  | { readonly ok: false; readonly problem: ImageProblem };

/** True when a declared `content-length` is over the request limit. */
export function requestTooLarge(contentLength: string | null): boolean {
  if (contentLength === null) return false;
  const length = Number(contentLength);
  return Number.isFinite(length) && length > MAX_REQUEST_BYTES;
}

/**
 * Checks the body's `image`: base64 that decodes to 1 byte to 5 MB, starting
 * with the JPEG signature FF D8 FF. The bytes are only inspected, never kept.
 */
export function checkImage(value: unknown): ImageCheck {
  if (typeof value !== "string" || value.length === 0) return { ok: false, problem: "missing" };

  let binary: string;
  try {
    binary = atob(value);
  } catch {
    return { ok: false, problem: "not_base64" };
  }

  if (binary.length === 0) return { ok: false, problem: "empty" };
  if (binary.length > MAX_IMAGE_BYTES) return { ok: false, problem: "too_large" };
  if (
    binary.length < 3 ||
    binary.charCodeAt(0) !== 0xff ||
    binary.charCodeAt(1) !== 0xd8 ||
    binary.charCodeAt(2) !== 0xff
  ) {
    return { ok: false, problem: "not_jpeg" };
  }
  return { ok: true, base64: value };
}

/** One bottle as the model reported it, after trimming and capping. */
export interface ReportedBottle {
  readonly seen: string;
  readonly catalogName: string | null;
  readonly confident: boolean;
}

/** The slice of an Anthropic Message the parser reads. */
export interface BottleMessage {
  readonly stop_reason: string | null;
  readonly content: readonly {
    readonly type: string;
    readonly name?: string;
    readonly input?: unknown;
  }[];
}

export type BottleReport =
  | { readonly ok: true; readonly bottles: readonly ReportedBottle[] }
  | { readonly ok: false; readonly reason: string };

/** Caps by code point, so a cut never splits a surrogate pair. */
function capText(text: string, max: number): string {
  const chars = [...text.trim()];
  return chars.length > max ? chars.slice(0, max).join("").trim() : chars.join("");
}

function parseBottle(value: unknown): ReportedBottle | null {
  if (typeof value !== "object" || value === null) return null;
  const { seen, catalogName, confident } = value as Record<string, unknown>;
  if (typeof seen !== "string" || typeof confident !== "boolean") return null;
  if (catalogName !== null && typeof catalogName !== "string") return null;
  const name = catalogName === null ? "" : catalogName.trim();
  return {
    seen: capText(seen, MAX_SEEN_LENGTH),
    catalogName: name === "" ? null : name,
    confident,
  };
}

/**
 * The `report_bottles` tool call as a list. No tool call, a refusal or cut off
 * reply, or any bottle that breaks the schema counts as a failed attempt
 * (spec 0074 Build details, model output).
 */
export function parseBottleReport(message: BottleMessage): BottleReport {
  if (message.stop_reason !== "tool_use") {
    return { ok: false, reason: `stop_reason:${message.stop_reason ?? "null"}` };
  }

  const toolUse = message.content.find(
    (block) => block.type === "tool_use" && block.name === BOTTLE_TOOL_NAME,
  );
  if (!toolUse) return { ok: false, reason: "no_tool_call" };

  const input = toolUse.input;
  if (typeof input !== "object" || input === null) return { ok: false, reason: "bad_input" };
  const { bottles } = input as { bottles?: unknown };
  if (!Array.isArray(bottles)) return { ok: false, reason: "bad_bottles" };

  const parsed = bottles.slice(0, MAX_REPORTED_BOTTLES).map(parseBottle);
  if (parsed.some((bottle) => bottle === null)) return { ok: false, reason: "bad_bottle" };

  return { ok: true, bottles: parsed as readonly ReportedBottle[] };
}
