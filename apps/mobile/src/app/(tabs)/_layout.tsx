import AppTabs from "@/components/app-tabs";

// The six tabs (spec 0102). Every other route opens on the root stack above
// this group, so the tab bar and badge bar show only on tab screens (AC-7).
export default function TabsLayout() {
  return <AppTabs />;
}
