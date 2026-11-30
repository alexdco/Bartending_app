// Pure prompt building, request checking, and reply parsing for
// draft-learn-article (spec 0069 AC-10, AC-14). No npm: or jsr: imports, so
// the root vitest runs it.
//
// The accuracy rules, the word range, the "##" heading rule, and the summary
// rules live here and only here (they moved from the retired offline
// generator). The reply is returned as written: a summary outside 70 to 160
// characters is not retried; the admin form's own validation flags it.

export const DRAFT_TOOL_NAME = "report_article_draft";

export const LEARN_CATEGORIES = ["tools", "spirits", "wine", "beer", "other"] as const;
export type LearnCategory = (typeof LEARN_CATEGORIES)[number];

export const MIN_WORDS = 300;
export const MAX_WORDS = 800;
export const SUMMARY_MIN_CHARS = 70;
export const SUMMARY_MAX_CHARS = 160;
const TITLE_MIN_CHARS = 3;
const TITLE_MAX_CHARS = 120;
const TOPIC_MIN_CHARS = 10;
const TOPIC_MAX_CHARS = 1_000;

// Spec 0033 (AC-10): the accuracy rules every draft is written under. They
// reduce errors but don't replace the fact check before publishing.
export const ACCURACY_RULES = [
  "Only state facts you are confident are true; leave out anything you can't stand behind.",
  "Never invent figures, ratios, prices, temperatures, or times. If you aren't sure of a number, describe the idea without one.",
  "Where storage or food safety matters (syrups, juices, dairy, eggs, opened wine or vermouth), say how to store it, including refrigeration, and give a bounded shelf life rather than saying it keeps indefinitely.",
  'Legal and label rules (proof, age statements, appellations, spirit definitions) differ by country: name the country a rule comes from, or hedge with wording like "in the US" or "in many countries".',
  "Describe techniques as they are really done; don't give steps that can't physically work.",
] as const;

export interface DraftRequest {
  readonly title: string;
  readonly category: LearnCategory;
  readonly topic: string;
}

export interface ArticleDraft {
  readonly bodyMarkdown: string;
  readonly summary: string;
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

const withinLength = (value: string, min: number, max: number): boolean => {
  const length = charLength(value);
  return length >= min && length <= max;
};

/** Checks the request body: title 3 to 120, a known category, topic 10 to 1,000. */
export function parseDraftRequest(body: unknown): Result<DraftRequest> {
  if (typeof body !== "object" || body === null) return { data: null, error: "invalid_body" };
  const { title, category, topic } = body as Record<string, unknown>;

  if (typeof title !== "string" || !withinLength(title.trim(), TITLE_MIN_CHARS, TITLE_MAX_CHARS)) {
    return { data: null, error: "invalid_title" };
  }
  if (typeof category !== "string" || !(LEARN_CATEGORIES as readonly string[]).includes(category)) {
    return { data: null, error: "invalid_category" };
  }
  if (typeof topic !== "string" || !withinLength(topic.trim(), TOPIC_MIN_CHARS, TOPIC_MAX_CHARS)) {
    return { data: null, error: "invalid_topic" };
  }

  return {
    data: { title: title.trim(), category: category as LearnCategory, topic: topic.trim() },
    error: null,
  };
}

export const SYSTEM_PROMPT = `You write short educational articles for the Learn section of a home bartending app.

Rules:
- The body is ${MIN_WORDS} to ${MAX_WORDS} words of Markdown. Start it with a "##" subheading. Never use a top level "#" heading, because the page already shows the title.
- Use headings, lists, and bold or italic where they help. No images and no HTML.
- Write for a curious home bartender, not a professional: accurate, clear, and practical.

Accuracy rules:
${ACCURACY_RULES.map((rule) => `- ${rule}`).join("\n")}

Also write a summary: one plain text sentence of ${SUMMARY_MIN_CHARS} to ${SUMMARY_MAX_CHARS} characters saying what the article covers. It is the article's search snippet and list subtitle. Topic only: never state a fact, figure, ratio, shelf life, or legal or label claim from the article. No Markdown, no leading or trailing spaces.

Answer only by calling the ${DRAFT_TOOL_NAME} tool.`;

/** The request as one JSON document inside a tag. */
export function draftUserText(request: DraftRequest): string {
  const data = { title: request.title, category: request.category, topic: request.topic };
  return `<article_request>\n${JSON.stringify(data, null, 2)}\n</article_request>\n\nWrite this article.`;
}

/** Checks the tool reply's shape (two non empty strings); the content is returned as written. */
export function parseArticleDraft(message: DraftMessage): Result<ArticleDraft> {
  if (message.stop_reason !== "tool_use") {
    return { data: null, error: `stop_reason:${message.stop_reason ?? "null"}` };
  }

  const toolUse = message.content.find(
    (block) => block.type === "tool_use" && block.name === DRAFT_TOOL_NAME,
  );
  if (!toolUse) return { data: null, error: "no_tool_call" };

  const input = toolUse.input;
  if (typeof input !== "object" || input === null) return { data: null, error: "bad_input" };

  const { bodyMarkdown, summary } = input as Record<string, unknown>;
  if (typeof bodyMarkdown !== "string" || bodyMarkdown.trim().length === 0) {
    return { data: null, error: "missing_body" };
  }
  if (typeof summary !== "string" || summary.trim().length === 0) {
    return { data: null, error: "missing_summary" };
  }

  return { data: { bodyMarkdown: bodyMarkdown.trim(), summary: summary.trim() }, error: null };
}
