import { describe, expect, it } from "vitest";
import { isAcceptedContentType, isExtensionNoise, parseCspReport, stripQuery } from "./csp-report";

function report(fields: Readonly<Record<string, unknown>>): string {
  return JSON.stringify({ "csp-report": fields });
}

const base = {
  "document-uri": "https://example.com/en/recipes/negroni?ref=x#top",
  "effective-directive": "img-src",
  "violated-directive": "img-src 'self'",
  "blocked-uri": "https://evil.example/pixel.png?token=secret",
  "source-file": "https://example.com/_next/static/chunks/app.js?v=1",
  "line-number": 42,
  disposition: "report",
};

describe("parseCspReport (AC-11)", () => {
  it("builds one log line with queries and fragments stripped", () => {
    expect(parseCspReport(report(base))).toEqual({
      event: "csp_violation",
      disposition: "report",
      directive: "img-src",
      blocked: "https://evil.example/pixel.png",
      document: "https://example.com/en/recipes/negroni",
      source: "https://example.com/_next/static/chunks/app.js",
      line: 42,
    });
  });

  it("falls back to violated-directive, report disposition, and null source and line", () => {
    const log = parseCspReport(
      report({
        "document-uri": "https://example.com/en",
        "violated-directive": "script-src",
        "blocked-uri": "inline",
      }),
    );
    expect(log).toEqual({
      event: "csp_violation",
      disposition: "report",
      directive: "script-src",
      blocked: "inline",
      document: "https://example.com/en",
      source: null,
      line: null,
    });
  });

  it("drops extension noise in blocked-uri or source-file", () => {
    expect(parseCspReport(report({ ...base, "blocked-uri": "chrome-extension://abc" }))).toBeNull();
    expect(
      parseCspReport(report({ ...base, "source-file": "moz-extension://abc/x.js" })),
    ).toBeNull();
  });

  it("drops malformed JSON, a missing report, and a missing document-uri", () => {
    expect(parseCspReport("{not json")).toBeNull();
    expect(parseCspReport(JSON.stringify([1]))).toBeNull();
    expect(parseCspReport(JSON.stringify({ other: {} }))).toBeNull();
    expect(parseCspReport(report({ ...base, "document-uri": undefined }))).toBeNull();
  });
});

describe("helpers", () => {
  it("accepts only the two report content types", () => {
    expect(isAcceptedContentType("application/csp-report")).toBe(true);
    expect(isAcceptedContentType("application/json; charset=utf-8")).toBe(true);
    expect(isAcceptedContentType("application/reports+json")).toBe(false);
    expect(isAcceptedContentType("text/plain")).toBe(false);
    expect(isAcceptedContentType(null)).toBe(false);
  });

  it("strips a query and fragment and keeps keywords", () => {
    expect(stripQuery("https://a.b/c?d=e#f")).toBe("https://a.b/c");
    expect(stripQuery("https://a.b/c#f?x")).toBe("https://a.b/c");
    expect(stripQuery("eval")).toBe("eval");
  });

  it("flags every extension scheme", () => {
    expect(isExtensionNoise("safari-extension://x", null)).toBe(true);
    expect(isExtensionNoise("", "safari-web-extension://x")).toBe(true);
    expect(isExtensionNoise("https://a.b", "https://a.b/x.js")).toBe(false);
  });
});
