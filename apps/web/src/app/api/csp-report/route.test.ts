import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const validBody = JSON.stringify({
  "csp-report": {
    "document-uri": "https://example.com/en?x=1",
    "effective-directive": "connect-src",
    "blocked-uri": "https://evil.example/collect?token=secret",
  },
});

function post(body: string, headers: Readonly<Record<string, string>> = {}): Request {
  return new Request("https://example.com/api/csp-report", {
    method: "POST",
    headers: { "content-type": "application/csp-report", ...headers },
    body,
  });
}

describe("POST /api/csp-report (AC-11)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("logs one stripped line for a valid report and answers 204 with no body", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await POST(post(validBody));
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toEqual({
      event: "csp_violation",
      disposition: "report",
      directive: "connect-src",
      blocked: "https://evil.example/collect",
      document: "https://example.com/en",
      source: null,
      line: null,
    });
  });

  it("accepts application/json too", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await POST(post(validBody, { "content-type": "application/json" }));
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a declared length over the cap", post(validBody, { "content-length": "9000" })],
    ["a body over the cap", post(JSON.stringify({ "csp-report": { pad: "x".repeat(9000) } }))],
    ["malformed JSON", post("{nope")],
    ["the reports+json type", post(validBody, { "content-type": "application/reports+json" })],
    [
      "extension noise",
      post(
        JSON.stringify({
          "csp-report": {
            "document-uri": "https://example.com/en",
            "blocked-uri": "chrome-extension://a",
          },
        }),
      ),
    ],
  ])("drops %s silently with 204", async (_label, request) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const response = await POST(request);
    expect(response.status).toBe(204);
    expect(warn).not.toHaveBeenCalled();
  });
});
