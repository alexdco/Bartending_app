import { useLocalSearchParams } from "expo-router";
import { parseVersionQuery } from "@bartendingapp/shared";

import { EmptyState } from "@/components/empty-state";
import { StandaloneVersionScreen } from "@/recipe-versions/standalone-version-screen";
import { useTranslation } from "react-i18next";

// Spec 0083 AC-9: a version whose original is gone or hidden in this mode.
export default function StandaloneVersionRoute() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const versionId = parseVersionQuery(id);
  return versionId ? (
    <StandaloneVersionScreen id={versionId} />
  ) : (
    <EmptyState title={t("recipeVersion.versionUnavailable")} />
  );
}
