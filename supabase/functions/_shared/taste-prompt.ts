// Spec 0081 AC-14: the AI drink idea prompt's taste line. Pure, with no npm:
// or jsr: imports, so the root vitest runs it.
//
// Only the strongest answers reach the prompt: tastes at +2 ("leans toward")
// and at -2 ("avoid"). With no profile, or no +2 or -2 value, the line is
// empty and the prompt is byte for byte unchanged. In mocktails only mode
// the Strong taste (boozy) is left out (AC-9).
//
// TASTE_AXES mirrors packages/shared/src/tasteProfile.ts (Edge Functions
// can't import packages/shared); a test keeps the two equal.

export const TASTE_AXES = [
  "sweet",
  "sour",
  "bitter",
  "boozy",
  "fruity",
  "refreshing",
  "creamy",
  "spicy",
] as const;

export type TasteAxis = (typeof TASTE_AXES)[number];

/** The profile columns this line reads; any other column is ignored. */
export type TasteRow = Readonly<Partial<Record<TasteAxis, number | null>>>;

/** The English words the model reads. "Strong" is stored in boozy. */
const TASTE_PROMPT_NAMES: Readonly<Record<TasteAxis, string>> = {
  sweet: "sweet",
  sour: "sour",
  bitter: "bitter",
  boozy: "strong",
  fruity: "fruity",
  refreshing: "refreshing",
  creamy: "creamy",
  spicy: "spicy",
};

function names(row: TasteRow, mocktailsOnly: boolean, value: 2 | -2): readonly string[] {
  return TASTE_AXES.filter((axis) => !(mocktailsOnly && axis === "boozy"))
    .filter((axis) => row[axis] === value)
    .map((axis) => TASTE_PROMPT_NAMES[axis]);
}

/** One line for the prompt, or "" when there is nothing at +2 or -2. */
export function tastePromptLine(row: TasteRow | null | undefined, mocktailsOnly: boolean): string {
  if (!row) return "";
  const likes = names(row, mocktailsOnly, 2);
  const dislikes = names(row, mocktailsOnly, -2);
  if (likes.length === 0 && dislikes.length === 0) return "";
  const leans =
    likes.length === 0 ? "" : `The user's taste leans toward ${likes.join(", ")} drinks.`;
  const avoid = dislikes.length === 0 ? "" : `Avoid ${dislikes.join(", ")} flavors.`;
  return [leans, avoid].filter((part) => part !== "").join(" ");
}
