import { describe, expect, it } from "vitest";
import { GLOSSARY_DRAFT_RULES as SHARED_RULES } from "../../../packages/shared/src/glossaryDraftRules";
import {
  LOCALE_AI_LANGUAGE as SHARED_LANGUAGES,
  NON_DEFAULT_LOCALES,
} from "../../../packages/shared/src/locale";
import {
  DRAFT_LOCALES,
  DRAFT_TOOL_NAME,
  draftToolSchema,
  draftUserText,
  GLOSSARY_DRAFT_RULES,
  LOCALE_AI_LANGUAGE,
  parseGlossaryDraft,
  parseGlossaryDraftRequest,
  SYSTEM_PROMPT,
} from "./glossary-draft";

// covers: spec 0088 AC-8 (request, prompt, reply) and AC-14 (drift).

const english = { name: "Dry shake", definition: "Shake without ice first.", forms: ["dry shake"] };
const valid = {
  slug: "dry-shake",
  english,
  locales: ["es", "ja"],
  examples: [{ recipeName: "Whiskey Sour", byLocale: { en: "Dry shake.", es: "Agitar en seco." } }],
};

describe("drift against packages/shared (AC-14)", () => {
  it("copies the prompt rules exactly", () => {
    expect(GLOSSARY_DRAFT_RULES).toEqual(SHARED_RULES);
  });

  it("copies the language names and the non English locales", () => {
    expect(LOCALE_AI_LANGUAGE).toEqual(SHARED_LANGUAGES);
    expect([...DRAFT_LOCALES]).toEqual([...NON_DEFAULT_LOCALES]);
  });

  it("puts every rule in the system prompt", () => {
    for (const rule of SHARED_RULES) expect(SYSTEM_PROMPT).toContain(rule);
  });
});

describe("parseGlossaryDraftRequest", () => {
  it("accepts a valid body and trims the English text", () => {
    const result = parseGlossaryDraftRequest({
      ...valid,
      english: { ...english, name: " Dry shake " },
    });
    expect(result.error).toBeNull();
    expect(result.data?.english.name).toBe("Dry shake");
    expect(result.data?.locales).toEqual(["es", "ja"]);
  });

  it("accepts a new term with a null slug and no examples", () => {
    expect(parseGlossaryDraftRequest({ ...valid, slug: null, examples: [] }).error).toBeNull();
  });

  it.each([
    ["not an object", null, "invalid_body"],
    [
      "English name too long",
      { ...valid, english: { ...english, name: "x".repeat(61) } },
      "invalid_english",
    ],
    [
      "English definition blank",
      { ...valid, english: { ...english, definition: " " } },
      "invalid_english",
    ],
    [
      "English forms not strings",
      { ...valid, english: { ...english, forms: [1] } },
      "invalid_english",
    ],
    ["no locales", { ...valid, locales: [] }, "invalid_locales"],
    ["English as a target", { ...valid, locales: ["en"] }, "invalid_locales"],
    ["a locale twice", { ...valid, locales: ["es", "es"] }, "invalid_locales"],
    [
      "seven examples",
      { ...valid, examples: Array(7).fill(valid.examples[0]) },
      "invalid_examples",
    ],
    [
      "an example text over 4,000 characters",
      { ...valid, examples: [{ recipeName: "X", byLocale: { en: "y".repeat(4001) } }] },
      "invalid_examples",
    ],
  ])("rejects %s", (_label, body, error) => {
    expect(parseGlossaryDraftRequest(body).error).toBe(error);
  });
});

describe("draftUserText and draftToolSchema", () => {
  it("sends only English and the requested locales' instructions", () => {
    const request = parseGlossaryDraftRequest({
      ...valid,
      locales: ["ja"],
      examples: [
        {
          recipeName: "Sour",
          byLocale: { en: "Dry  shake.", es: "Agitar.", ja: "ドライシェイク。" },
        },
      ],
    });
    const text = draftUserText(request.data!);
    expect(text).toContain('"en": "Dry shake."');
    expect(text).toContain("ドライシェイク");
    expect(text).not.toContain("Agitar");
    expect(text).toContain("ja (Japanese)");
  });

  it("asks for exactly the requested locales", () => {
    const schema = draftToolSchema(["es", "zh"]) as {
      properties: { locales: { required: string[]; properties: Record<string, unknown> } };
    };
    expect(schema.properties.locales.required).toEqual(["es", "zh"]);
    expect(Object.keys(schema.properties.locales.properties)).toEqual(["es", "zh"]);
  });
});

describe("parseGlossaryDraft", () => {
  const reply = (input: unknown, stop = "tool_use") => ({
    stop_reason: stop,
    content: [{ type: "tool_use", name: DRAFT_TOOL_NAME, input }],
  });

  it("returns each locale trimmed, with blank and repeated forms dropped", () => {
    const result = parseGlossaryDraft(
      reply({
        locales: {
          es: {
            name: " Batido en seco ",
            definition: "Agitar sin hielo. ",
            forms: [" agitar en seco", "agitar en seco", ""],
          },
        },
      }),
      ["es"],
    );
    expect(result).toEqual({
      data: {
        es: { name: "Batido en seco", definition: "Agitar sin hielo.", forms: ["agitar en seco"] },
      },
      error: null,
    });
  });

  it("returns a rule breaking draft as written (the editor flags it)", () => {
    const result = parseGlossaryDraft(
      reply({ locales: { zh: { name: "干摇", definition: "x".repeat(300), forms: ["摇"] } } }),
      ["zh"],
    );
    expect(result.data?.zh?.forms).toEqual(["摇"]);
    expect(result.data?.zh?.definition).toHaveLength(300);
  });

  it("rejects a missing locale, a wrong stop reason, or no tool call", () => {
    expect(parseGlossaryDraft(reply({ locales: {} }), ["es"]).error).toBe("missing_es");
    expect(parseGlossaryDraft(reply({}, "max_tokens"), ["es"]).error).toBe(
      "stop_reason:max_tokens",
    );
    expect(parseGlossaryDraft({ stop_reason: "tool_use", content: [] }, ["es"]).error).toBe(
      "no_tool_call",
    );
  });
});
