import { ShelfScanScreen } from "@/pantry/shelf-scan-screen";

// Spec 0074 AC-1: opened from the pantry screen's "Scan your shelf" button.
// The scan runs here and its result stays in local state, never in params.
export default function PantryScanRoute() {
  return <ShelfScanScreen />;
}
