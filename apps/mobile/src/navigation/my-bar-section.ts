// Spec 0106 AC-4: My bar holds three sections. The route param is the one
// source of which shows, so a later goToTab with another section wins over an
// earlier pick. Kept free of react-native so tests can load it under node.
export const MY_BAR_SECTIONS = ["ideas", "pantry", "shopping"] as const;

export type MyBarSection = (typeof MY_BAR_SECTIONS)[number];

/** The section a route param names; anything else falls back to ideas. */
export const parseMyBarSection = (param: string | readonly string[] | undefined): MyBarSection =>
  MY_BAR_SECTIONS.find((section) => section === param) ?? "ideas";
