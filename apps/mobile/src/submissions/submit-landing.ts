// Spec 0104 AC-8: where a saved new recipe lands once its modal closes. Back
// alone when My Recipes is right beneath the modal, so there is never a
// second copy; otherwise My Recipes opens on top of where you came from.

/** The root stack's name for `src/app/my-recipes/index.tsx` (no my-recipes layout). */
export const MY_RECIPES_ROUTE_NAME = "my-recipes/index";

export type SubmitLanding = "back" | "back-then-my-recipes";

export const submitLanding = (belowRouteName: string | undefined): SubmitLanding =>
  belowRouteName === MY_RECIPES_ROUTE_NAME ? "back" : "back-then-my-recipes";
