/** A recipe's alcoholic status as shown. Optional alcohol reads as a cocktail. */
export function alcoholicStatusLabel(status: string): string {
  switch (status) {
    case "alcoholic":
    case "optional":
      return "Cocktail";
    case "non_alcoholic":
      return "Mocktail";
    default:
      return "Unknown";
  }
}
