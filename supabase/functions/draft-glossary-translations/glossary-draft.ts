// Pure prompt building, request checking, and reply parsing for
// draft-glossary-translations (spec 0088 AC-8). No npm: or jsr: imports, so
// the root vitest runs it.
//
// GLOSSARY_DRAFT_RULES and LOCALE_AI_LANGUAGE are hand copies of
// packages/shared/src/glossaryDraftRules.ts and locale.ts (Edge Functions
// can't import that package). glossary-draft.test.ts fails when they differ.
// A draft that breaks a rule is returned as is; the editor's validator flags it.

export const DRAFT_TOOL_NAME = "report_glossary_translations";

export const GLOSSARY_DRAFT_RULES: readonly string[] = [
  "name: the name bartenders use in that language, short, as a heading, at most 60 characters.",
  "definition: what the technique is and why it is done, in one or two plain sentences, at most 280 characters, written for a home bartender. It must be alcohol neutral: true for any drink, alcoholic or not, never naming a spirit, wine, or beer as required. Use the language's usual punctuation, no dashes, no marketing tone. In Korean, Japanese, and Chinese use the usual polite written style of recipe text.",
  "forms: every way this technique is written in that language's recipe instructions you are shown, copied exactly as it appears there (inflections, plurals, conjugations, spelling variants), lowercase unless the language has no case. A form must be the technique words only, never with a particle, article, or object attached unless the language writes them as one word. Each form is at most 40 characters.",
  "For Japanese, Korean, and Chinese, every form must be at least 2 characters and must not be a piece of a common unrelated word.",
  "Only list forms that really mean this technique. Leave forms empty for a language whose instructions you are shown never write it, or when you are shown no instructions in that language.",
];

export const DRAFT_LOCALES = ["es", "pt", "fr", "ru", "hi", "ja", "ko", "zh"] as const;
export type DraftLocale = (typeof DRAFT_LOCALES)[number];

export const LOCALE_AI_LANGUAGE: Readonly<Record<"en" | DraftLocale, string>> = {
  en: "English",
  es: "Latin American Spanish",
  pt: "Brazilian Portuguese",
  fr: "French as written in France",
  ru: "Russian",
  hi: "Hindi",
  ja: "Japanese",
  ko: "Korean",
  zh: "Simplified Chinese as written in mainland China",
};

export const MAX_EXAMPLES = 6;
export const MAX_EXAMPLE_CHARS = 4_000;
const NAME_MAX = 60;
const DEFINITION_MAX = 280;
const FORM_MAX = 40;
const MAX_FORMS = 40;
const SLUG_MAX = 60;
const RECIPE_NAME_MAX = 200;

export interface GlossaryDraftEntry {
  readonly name: string;
  readonly definition: string;
  readonly forms: readonly string[];
}

export interface GlossaryDraftExample {
  readonly recipeName: string;
  readonly byLocale: Readonly<Partial<Record<"en" | DraftLocale, string>>>;
}

export interface GlossaryDraftRequest {
  /** Null for a new term; only a label in the prompt. */
  readonly slug: string | null;
  readonly english: GlossaryDraftEntry;
  readonly locales: readonly DraftLocale[];
  readonly examples: readonly GlossaryDraftExample[];
}

/** The slice of an Anthropic Message the parser reads. */
export interface DraftMessage {
  readonly stop_reason: string | null;
  readonly content: readonly {
    readonly type: string;
    readonly name?: string;
    readonly input?: unknown;
  }[];
}

type Result<T> =
  { readonly data: T; readonly error: null } | { readonly data: null; readonly error: string };

const charLength = (value: string): number => [...value].length;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isDraftLocale = (value: unknown): value is DraftLocale =>
  typeof value === "string" && (DRAFT_LOCALES as readonly string[]).includes(value);

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

/**
 * Checks the request body: English name 1 to 60 and definition 1 to 280
 * characters, 1 to 8 distinct non English locales, at most 6 examples of at
 * most 4,000 characters per text.
 */
export function parseGlossaryDraftRequest(body: unknown): Result<GlossaryDraftRequest> {
  if (!isRecord(body)) return { data: null, error: "invalid_body" };
  const { slug, english, locales, examples } = body;

  if (slug !== null && (typeof slug !== "string" || charLength(slug) > SLUG_MAX)) {
    return { data: null, error: "invalid_slug" };
  }
  if (!isRecord(english)) return { data: null, error: "invalid_english" };
  const { name, definition, forms } = english;
  if (
    typeof name !== "string" ||
    typeof definition !== "string" ||
    !isStringList(forms) ||
    charLength(name.trim()) < 1 ||
    charLength(name.trim()) > NAME_MAX ||
    charLength(definition.trim()) < 1 ||
    charLength(definition.trim()) > DEFINITION_MAX ||
    forms.length > MAX_FORMS ||
    forms.some((form) => charLength(form) > FORM_MAX)
  ) {
    return { data: null, error: "invalid_english" };
  }
  if (
    !Array.isArray(locales) ||
    locales.length < 1 ||
    locales.length > DRAFT_LOCALES.length ||
    !locales.every(isDraftLocale) ||
    new Set(locales).size !== locales.length
  ) {
    return { data: null, error: "invalid_locales" };
  }
  if (!Array.isArray(examples) || examples.length > MAX_EXAMPLES) {
    return { data: null, error: "invalid_examples" };
  }
  const parsedExamples: GlossaryDraftExample[] = [];
  for (const example of examples) {
    if (!isRecord(example) || !isRecord(example.byLocale)) {
      return { data: null, error: "invalid_examples" };
    }
    const { recipeName, byLocale } = example;
    if (typeof recipeName !== "string" || charLength(recipeName) > RECIPE_NAME_MAX) {
      return { data: null, error: "invalid_examples" };
    }
    const entries = Object.entries(byLocale);
    if (
      !entries.every(
        ([locale, text]) =>
          (locale === "en" || isDraftLocale(locale)) &&
          typeof text === "string" &&
          charLength(text) <= MAX_EXAMPLE_CHARS,
      )
    ) {
      return { data: null, error: "invalid_examples" };
    }
    parsedExamples.push({
      recipeName,
      byLocale: Object.fromEntries(entries) as Partial<Record<"en" | DraftLocale, string>>,
    });
  }

  return {
    data: {
      slug: slug as string | null,
      english: { name: name.trim(), definition: definition.trim(), forms },
      locales,
      examples: parsedExamples,
    },
    error: null,
  };
}

export const SYSTEM_PROMPT = `You translate entries of a bar technique glossary for a cocktail and mocktail app. Readers tap a technique word in a recipe's instructions and see a short explanation. You are given the English entry and real recipe instructions that use the technique. For each language you are asked for, return the entry written natively in that language, not a word for word translation.

Rules:
${GLOSSARY_DRAFT_RULES.map((rule) => `- ${rule}`).join("\n")}

Answer only by calling the ${DRAFT_TOOL_NAME} tool.`;

/** The tool schema for the requested locales only. */
export function draftToolSchema(locales: readonly DraftLocale[]): Record<string, unknown> {
  const entry = {
    type: "object",
    properties: {
      name: { type: "string" },
      definition: { type: "string" },
      forms: { type: "array", items: { type: "string" } },
    },
    required: ["name", "definition", "forms"],
    additionalProperties: false,
  };
  return {
    type: "object",
    properties: {
      locales: {
        type: "object",
        properties: Object.fromEntries(locales.map((locale) => [locale, entry])),
        required: [...locales],
        additionalProperties: false,
      },
    },
    required: ["locales"],
    additionalProperties: false,
  };
}

/** The term, the languages wanted, and the sample instructions, as one tagged JSON document. */
export function draftUserText(request: GlossaryDraftRequest): string {
  const languages = request.locales.map((locale) => `${locale} (${LOCALE_AI_LANGUAGE[locale]})`);
  const examples = request.examples.map((example) => ({
    recipe: example.recipeName,
    instructions: Object.fromEntries(
      (["en", ...request.locales] as const).flatMap((locale) => {
        const text = example.byLocale[locale];
        return text ? [[locale, text.replace(/\s+/g, " ").trim()]] : [];
      }),
    ),
  }));
  const data = {
    ...(request.slug === null ? {} : { slug: request.slug }),
    english: request.english,
    languages,
    sample_instructions: examples,
  };
  return `<glossary_request>\n${JSON.stringify(data, null, 2)}\n</glossary_request>\n\nWrite the entry for each language listed.`;
}

/**
 * Checks the tool reply's shape: every requested locale with a name,
 * definition, and forms list. Text is trimmed and blank or repeated forms
 * dropped; everything else is returned as written.
 */
export function parseGlossaryDraft(
  message: DraftMessage,
  locales: readonly DraftLocale[],
): Result<Partial<Record<DraftLocale, GlossaryDraftEntry>>> {
  if (message.stop_reason !== "tool_use") {
    return { data: null, error: `stop_reason:${message.stop_reason ?? "null"}` };
  }
  const toolUse = message.content.find(
    (block) => block.type === "tool_use" && block.name === DRAFT_TOOL_NAME,
  );
  if (!toolUse) return { data: null, error: "no_tool_call" };
  if (!isRecord(toolUse.input) || !isRecord(toolUse.input.locales)) {
    return { data: null, error: "bad_input" };
  }
  const reply = toolUse.input.locales;
  const entries: [DraftLocale, GlossaryDraftEntry][] = [];
  for (const locale of locales) {
    const entry = reply[locale];
    if (
      !isRecord(entry) ||
      typeof entry.name !== "string" ||
      typeof entry.definition !== "string" ||
      !isStringList(entry.forms)
    ) {
      return { data: null, error: `missing_${locale}` };
    }
    const forms = [
      ...new Set(entry.forms.map((form) => form.trim()).filter((form) => form !== "")),
    ];
    entries.push([locale, { name: entry.name.trim(), definition: entry.definition.trim(), forms }]);
  }
  return { data: Object.fromEntries(entries), error: null };
}
