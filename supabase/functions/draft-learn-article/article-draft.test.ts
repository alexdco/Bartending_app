import { describe, expect, it } from "vitest";
import {
  ACCURACY_RULES,
  DRAFT_TOOL_NAME,
  draftUserText,
  parseArticleDraft,
  parseDraftRequest,
  SYSTEM_PROMPT,
} from "./article-draft";

const toolReply = (input: unknown) => ({
  stop_reason: "tool_use",
  content: [{ type: "tool_use", name: DRAFT_TOOL_NAME, input }],
});

describe("parseDraftRequest (spec 0069 AC-10)", () => {
  const valid = {
    title: "What Is a Jigger?",
    category: "tools",
    topic: "Jigger sizes and how to use one",
  };

  it("accepts a valid request and trims it", () => {
    expect(parseDraftRequest({ ...valid, title: "  What Is a Jigger?  " })).toEqual({
      data: valid,
      error: null,
    });
  });

  it("rejects a short title, an unknown category, and a short or long topic", () => {
    expect(parseDraftRequest({ ...valid, title: "Ab" }).error).toBe("invalid_title");
    expect(parseDraftRequest({ ...valid, category: "cocktails" }).error).toBe("invalid_category");
    expect(parseDraftRequest({ ...valid, topic: "too short" }).error).toBe("invalid_topic");
    expect(parseDraftRequest({ ...valid, topic: "x".repeat(1001) }).error).toBe("invalid_topic");
    expect(parseDraftRequest(null).error).toBe("invalid_body");
  });

  it("counts characters as code points, like Postgres char_length", () => {
    expect(parseDraftRequest({ ...valid, title: "🍸🍸🍸" }).error).toBeNull();
  });
});

describe("SYSTEM_PROMPT (spec 0069 AC-14)", () => {
  it("carries every accuracy rule, the word range, the heading rule, and the summary rules", () => {
    for (const rule of ACCURACY_RULES) {
      expect(SYSTEM_PROMPT).toContain(rule);
    }
    expect(SYSTEM_PROMPT).toContain("300 to 800 words");
    expect(SYSTEM_PROMPT).toContain('"##" subheading');
    expect(SYSTEM_PROMPT).toContain('Never use a top level "#" heading');
    expect(SYSTEM_PROMPT).toContain("70 to 160 characters");
    expect(SYSTEM_PROMPT).toContain("No images and no HTML");
  });

  it("puts the request inside a data tag", () => {
    const text = draftUserText({
      title: "Bar Spoon",
      category: "tools",
      topic: "What a bar spoon is for",
    });
    expect(text).toMatch(/^<article_request>\n/);
    expect(text).toContain('"title": "Bar Spoon"');
  });
});

describe("parseArticleDraft", () => {
  it("returns the body and summary as written, trimmed", () => {
    expect(
      parseArticleDraft(toolReply({ bodyMarkdown: " ## Intro\n\nText ", summary: " Short. " })),
    ).toEqual({
      data: { bodyMarkdown: "## Intro\n\nText", summary: "Short." },
      error: null,
    });
  });

  it("rejects a reply that didn't call the tool or is missing a field", () => {
    expect(parseArticleDraft({ stop_reason: "end_turn", content: [] }).error).toBe(
      "stop_reason:end_turn",
    );
    expect(parseArticleDraft({ stop_reason: "tool_use", content: [] }).error).toBe("no_tool_call");
    expect(parseArticleDraft(toolReply({ summary: "x" })).error).toBe("missing_body");
    expect(parseArticleDraft(toolReply({ bodyMarkdown: "## A" })).error).toBe("missing_summary");
  });
});
