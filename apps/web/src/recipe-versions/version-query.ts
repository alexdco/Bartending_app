// Spec 0083: the web query names; the parsing lives in the shared
// recipeVersionStart.ts so mobile reads its route params the same way.

export {
  editorStartOrigin,
  editorStartQuery,
  parseEditorStart,
  parseVersionQuery,
  RECIPE_START,
  type EditorSearchParams,
  type EditorStart,
} from "@bartendingapp/shared";

/** The recipe page's version query (`?version=<id>`, AC-6). */
export const VERSION_QUERY = "version";
