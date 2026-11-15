// English store listing (App Store en-US, Play en-US). Also the fallback
// listing for Korean, Hindi, and Russian store visitors. Spec 0057.
import type { StoreListing } from "./types";

const ageLine = "For adults of legal drinking age. Please drink responsibly.";

const description = `Make drinks from what you already have. Tell Cocktailist what is in your bar, and it shows you every cocktail you can make right now, plus the ones you are one bottle away from.

YOUR PANTRY, FIRST
Add your bottles, mixers, and fresh ingredients once. Cocktailist matches them against every recipe, so you stop scrolling through drinks you cannot make tonight.

AI DRINK IDEAS FROM YOUR PANTRY
Nothing in the catalog fits what you have? Ask for drink ideas and get original recipes built only from the ingredients on your shelf.

COCKTAIL AND MOCKTAIL RECIPES
Search classics and modern drinks by name, spirit, or ingredient. Every recipe has clear measures, steps, glassware, and garnish. Save favorites, and send missing ingredients straight to your shopping list.

LEARN AND QUIZZES
Short articles on techniques, spirits, and bar basics, with quizzes to check what you picked up.

FOR HOSTS AND BARTENDERS
The batch calculator scales any recipe for a party, with dilution worked out for you. Bartender Mode gives you fast search and a shared recipe list for the bar you work at.

Sign in is optional. Guests get the whole app, and signing in keeps your pantry and favorites in sync across devices. Cocktailist is free, with no ads and no in app purchases.

${ageLine}`;

export const en: StoreListing = {
  locale: "en",
  ageLine,
  releaseNotes:
    "Welcome to Cocktailist. Tell it what is in your bar, see what you can make right now, and get AI drink ideas for the rest. Cheers!",
  appStore: {
    locale: "en-US",
    name: "Cocktailist: Cocktail Recipes",
    subtitle: "Make drinks from what you have",
    keywords: [
      "mocktail",
      "mixology",
      "bartender",
      "liquor",
      "ingredient",
      "gin",
      "vodka",
      "rum",
      "tequila",
      "whiskey",
      "margarita",
      "mojito",
      "martini",
    ],
    promotionalText:
      "Tell Cocktailist what is in your bar and see what you can make right now. Missing something? Get AI drink ideas from your pantry.",
    description,
  },
  play: {
    locale: "en-US",
    title: "Cocktailist: Cocktail Recipes",
    shortDescription:
      "Make cocktails from what you already have, with AI drink ideas for the rest.",
    fullDescription: description,
  },
};
