import { useLocalSearchParams } from "expo-router";

import { CreatorScreen } from "@/creators/creator-screen";

// Spec 0110 AC-1: a creator's page, opened from a recipe credit or the
// account screen's View my page link.
export default function CreatorRoute() {
  const { publicId: raw } = useLocalSearchParams<{ publicId?: string }>();
  return <CreatorScreen publicId={typeof raw === "string" ? raw : ""} />;
}
