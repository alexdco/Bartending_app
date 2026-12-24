// Parsing for browser CSP violation reports sent to /api/csp-report
// (spec 0085 AC-11). Pure: the route handler does the reading and logging.

/** Reports over this many bytes (declared or actual) are dropped unread or unlogged. */
export const CSP_REPORT_MAX_BYTES = 8192;

export interface CspViolationLog {
  readonly event: "csp_violation";
  readonly disposition: string;
  readonly directive: string;
  readonly blocked: string;
  readonly document: string;
  readonly source: string | null;
  readonly line: number | null;
}

const ACCEPTED_CONTENT_TYPES: ReadonlySet<string> = new Set([
  "application/csp-report",
  "application/json",
]);

const EXTENSION_SCHEMES: readonly string[] = [
  "chrome-extension:",
  "moz-extension:",
  "safari-extension:",
  "safari-web-extension:",
];

/** True for `application/csp-report` or `application/json`, parameters ignored. */
export function isAcceptedContentType(contentType: string | null): boolean {
  const mediaType = contentType?.split(";")[0]?.trim().toLowerCase();
  return mediaType !== undefined && ACCEPTED_CONTENT_TYPES.has(mediaType);
}

/** Drops the query string and fragment (signed Storage URLs carry tokens there). */
export function stripQuery(url: string): string {
  return url.split(/[?#]/, 1)[0] ?? "";
}

/** True when a browser extension, not the site, caused the report. */
export function isExtensionNoise(blocked: string, source: string | null): boolean {
  return [blocked, source ?? ""].some((value) =>
    EXTENSION_SCHEMES.some((scheme) => value.startsWith(scheme)),
  );
}

function stringField(record: Readonly<Record<string, unknown>>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The log line for a `{"csp-report": {...}}` body, or null when it should be
 * dropped: malformed JSON, no report object, no `document-uri`, or extension
 * noise.
 */
export function parseCspReport(body: string): CspViolationLog | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (!isRecord(parsed)) return null;
  const report = parsed["csp-report"];
  if (!isRecord(report)) return null;

  const documentUri = stringField(report, "document-uri");
  if (!documentUri) return null;

  const blocked = stringField(report, "blocked-uri") ?? "";
  const source = stringField(report, "source-file") ?? null;
  if (isExtensionNoise(blocked, source)) return null;

  const line = report["line-number"];
  return {
    event: "csp_violation",
    disposition: stringField(report, "disposition") ?? "report",
    directive:
      stringField(report, "effective-directive") ?? stringField(report, "violated-directive") ?? "",
    blocked: stripQuery(blocked),
    document: stripQuery(documentUri),
    source: source === null ? null : stripQuery(source),
    line: typeof line === "number" && Number.isFinite(line) ? line : null,
  };
}
