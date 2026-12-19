// Naming styles for AI drink ideas (spec 0099).
// docs/specs/0099-ai-drink-idea-name-variety/index.md
//
// Pure and import free, so the root vitest can run it (same rule as
// idea-checks.ts, spec 0059 AC-10). One style is picked per request and adds
// one prompt sentence that shapes the name only, never the drink.

export type NameStyle = { readonly id: string; readonly phrase: string };

// The 24 reviewed styles, in spec table order (AC-1). Each phrase is the text
// after "draw the name from" and is English for every locale (AC-3).
export const NAME_STYLES: readonly NameStyle[] = [
  {
    id: "place",
    phrase: "a real or imagined place, such as a coast, a city street, or a mountain pass",
  },
  {
    id: "time-of-day",
    phrase: "a time of day, such as dawn, a long lunch, or the last hour before closing",
  },
  { id: "season", phrase: "a season, a month, or a holiday of the year" },
  { id: "weather", phrase: "the weather or the sky" },
  { id: "color", phrase: "a color or a shade" },
  { id: "texture", phrase: "a texture or a feeling, such as silk, a cool breeze, or warm sand" },
  { id: "mood", phrase: "a mood or an emotion" },
  { id: "motion", phrase: "movement or speed, such as a drift, a sprint, or a slow turn" },
  { id: "sound", phrase: "a sound or a kind of music" },
  { id: "legend", phrase: "a myth, a legend, or a folk tale" },
  { id: "landscape", phrase: "a landscape, such as a meadow, a forest, a desert, or a canyon" },
  { id: "animal", phrase: "an animal" },
  { id: "sky-at-night", phrase: "the moon, the stars, or the planets" },
  { id: "water", phrase: "the sea, a river, a lake, or rain" },
  {
    id: "journey",
    phrase: "a journey or a way of travelling, such as a night train or a sailboat",
  },
  { id: "old-trade", phrase: "an old craft or trade, such as a tailor, a sailor, or a mapmaker" },
  { id: "light", phrase: "light or shadow" },
  { id: "stone", phrase: "a stone, a metal, or a gem" },
  { id: "dance", phrase: "a dance" },
  {
    id: "occasion",
    phrase: "an occasion, such as a celebration, a quiet evening, or a long weekend",
  },
  { id: "memory", phrase: "a childhood memory or a game" },
  { id: "building", phrase: "a building or a room, such as a porch, a library, or a lighthouse" },
  { id: "fabric", phrase: "a fabric or a garment" },
  { id: "element", phrase: "fire, smoke, frost, or another element of nature" },
];

/**
 * Picks one style from a random number in [0, 1) (AC-2). Out of range values
 * clamp: 1 or more gives the last style, a negative number or NaN the first.
 * Production passes Math.random; tests pass a fixed function.
 */
export function pickNameStyle(random: () => number): NameStyle {
  const last = NAME_STYLES.length - 1;
  const index = Math.floor(random() * NAME_STYLES.length);
  const clamped = Number.isNaN(index) || index < 0 ? 0 : Math.min(index, last);
  return NAME_STYLES[clamped];
}

/** The one prompt sentence for a style (AC-3). English for every locale. */
export function nameStylePromptLine(style: NameStyle): string {
  return (
    `For this idea only, draw the name from ${style.phrase}. ` +
    `This shapes the name only: do not change the ingredients, amounts, method, or steps to fit it, ` +
    `and every name rule above still applies, so the name is never a real cocktail's name.`
  );
}
