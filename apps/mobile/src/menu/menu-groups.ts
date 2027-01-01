// Spec 0108 AC-4, AC-6: what the Menu tab lists, and for whom. Kept free of
// react-native so tests can load it under node.

export type MenuItemId =
  | "party"
  | "batch"
  | "shopping"
  | "scan"
  | "starterKit"
  | "popular"
  | "taste"
  | "learn"
  | "quizzes"
  | "invent"
  | "myRecipes"
  | "submit"
  | "service";

export type MenuGroupId = "plan" | "discover" | "create";

export interface MenuGroup {
  readonly id: MenuGroupId;
  readonly items: readonly MenuItemId[];
}

export interface MenuAudience {
  /** The under age mode, where bar and account features are hidden (spec 0063). */
  readonly mocktailsOnly: boolean;
  /** Signed in with Bartender Mode on: the only people Service is for. */
  readonly bartender: boolean;
}

const GROUPS: readonly MenuGroup[] = [
  { id: "plan", items: ["party", "batch", "shopping", "scan", "starterKit"] },
  { id: "discover", items: ["popular", "taste", "learn", "quizzes"] },
  { id: "create", items: ["invent", "myRecipes", "submit", "service"] },
];

// The screens withMocktailsHidden replaces with a notice in the mode.
const HIDDEN_IN_MOCKTAILS_ONLY: ReadonlySet<MenuItemId> = new Set([
  "quizzes",
  "myRecipes",
  "submit",
  "service",
]);

export const menuGroups = ({ mocktailsOnly, bartender }: MenuAudience): readonly MenuGroup[] =>
  GROUPS.map((group) => ({
    ...group,
    items: group.items.filter(
      (item) =>
        !(mocktailsOnly && HIDDEN_IN_MOCKTAILS_ONLY.has(item)) && (item !== "service" || bartender),
    ),
  })).filter((group) => group.items.length > 0);
