import { useLocalSearchParams } from "expo-router";
import {
  parseEditorStart,
  parseVersionQuery,
  type EditorSearchParams,
} from "@bartendingapp/shared";

import { VersionEditorScreen } from "@/recipe-versions/version-editor-screen";

// Spec 0083 AC-1, AC-11, AC-12: the version editor for this recipe. `edit`
// opens a saved version; otherwise `from` (and its params) says where a new
// version starts.
export default function RecipeVersionEditorRoute() {
  const params = useLocalSearchParams<
    { id: string; edit?: string | string[] } & {
      [K in keyof EditorSearchParams]?: string | string[];
    }
  >();
  return (
    <VersionEditorScreen
      recipeId={params.id}
      editId={parseVersionQuery(params.edit)}
      start={parseEditorStart(params)}
    />
  );
}
