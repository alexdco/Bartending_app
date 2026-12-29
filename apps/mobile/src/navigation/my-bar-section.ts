// Spec 0108 AC-1: My bar opens on an overview, and each part of it is a
// section. The route param is the one source of which shows, so a later goToTab
// with another section wins over an earlier pick. Kept free of react-native so
// tests can load it under node.
export const MY_BAR_SECTIONS = ["overview", "ideas", "invent", "pantry", "shopping"] as const;

export type MyBarSection = (typeof MY_BAR_SECTIONS)[number];

type RouteParam = string | readonly string[] | undefined;

export const parseMyBarSection = (param: RouteParam): MyBarSection =>
  MY_BAR_SECTIONS.find((section) => section === param) ?? "overview";

// Spec 0108 AC-3: Pantry's own tabs, picked by the `tab` route param.
export const PANTRY_TABS = ["bottles", "gear", "next"] as const;

export type PantryTab = (typeof PANTRY_TABS)[number];

export const parsePantryTab = (param: RouteParam): PantryTab =>
  PANTRY_TABS.find((tab) => tab === param) ?? "bottles";
