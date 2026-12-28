export type AlcoholicStatusKey = "alcoholic" | "nonAlcoholic" | "unknown";

/**
 * The `alcoholicStatus` message key for a recipe's alcoholic status. Optional
 * alcohol reads as a cocktail, so it shares the "alcoholic" key.
 */
export function alcoholicStatusKey(status: string): AlcoholicStatusKey {
  switch (status) {
    case "alcoholic":
    case "optional":
      return "alcoholic";
    case "non_alcoholic":
      return "nonAlcoholic";
    default:
      return "unknown";
  }
}
