// Spec 0104: the capture flows that open as modals instead of pushing. The
// root layout gives each one modal presentation; every other route keeps the
// push from spec 0102. The only place that decides which routes are modals,
// and kept free of react-native so the route test can load it under node.
export const MODAL_ROUTES = ["pantry-scan", "bar-recipe-form", "my-recipes/new"] as const;

export type ModalRoute = (typeof MODAL_ROUTES)[number];
