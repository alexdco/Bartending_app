import { useLocalSearchParams } from "expo-router";

import { PartyPlanScreen } from "@/party/party-plan-screen";

export default function PartyPlanRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <PartyPlanScreen id={id} />;
}
