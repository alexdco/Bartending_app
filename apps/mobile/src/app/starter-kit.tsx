import { StarterKitScreen } from "@/starter-kit/starter-kit-screen";

// Spec 0077 AC-1: opened from the pantry screen's "Build a starter kit" link
// and its empty state. Not a tab: like pantry-scan, it is a stack screen the
// tab bar does not list. The kit size is the `size` route param (AC-9).
export default function StarterKitRoute() {
  return <StarterKitScreen />;
}
