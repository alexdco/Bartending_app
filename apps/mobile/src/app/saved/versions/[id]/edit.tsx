import { useLocalSearchParams } from "expo-router";
import { parseVersionQuery, RECIPE_START } from "@bartendingapp/shared";

import { VersionEditorScreen } from "@/recipe-versions/version-editor-screen";

// Spec 0083 AC-5, AC-9: edit a version from My versions or the standalone
// view, also once its original is gone.
export default function StandaloneVersionEditRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <VersionEditorScreen recipeId={null} editId={parseVersionQuery(id)} start={RECIPE_START} />
  );
}
