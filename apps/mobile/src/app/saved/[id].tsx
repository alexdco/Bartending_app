import { useLocalSearchParams } from "expo-router";

import { CollectionScreen } from "@/collections/collection-screen";

export default function CollectionRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CollectionScreen id={id} />;
}
