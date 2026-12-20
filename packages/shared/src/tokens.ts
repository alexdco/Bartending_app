// Design tokens: the single source of truth for both apps' styling systems.
// Values documented in docs/design/design.md; that file is the human reference,
// this module is authoritative if the two ever drift.

export interface ColorTokens {
  bg: string;
  surface: string;
  /** A raised panel on top of the page: featured cards, menus, dialogs. */
  surfaceElevated: string;
  /** Navigation bar, inputs, chips and secondary controls. */
  surfaceControl: string;
  /** Selected and hover fills. */
  surfaceSelected: string;
  /** Interactive boundaries (inputs, chips, secondary buttons); meets 3:1. */
  border: string;
  /** Quiet decorative boundaries (cards, dividers, nav and footer rules). */
  borderSubtle: string;
  /** A card or control boundary under the pointer. */
  borderHover: string;
  text: string;
  textMuted: string;
  accent: string;
  /** The accent fill under the pointer; keeps accentText at 4.5:1. */
  accentHover: string;
  accentText: string;
  /** Light accent for links, small labels and supporting icons on bg or surface. */
  accentSoft: string;
  focus: string;
  danger: string;
  dangerText: string;
  /** Navigation bar and footer: a dark panel in both themes. */
  surfaceNav: string;
  /** Featured cards (Drink of the day): a dark panel in both themes. */
  surfaceFeature: string;
  /** The pantry empty state panel: a dark panel in both themes. */
  surfaceEmpty: string;
  /**
   * The inverse set: what text, controls and boundaries use on the dark
   * panels above (surfaceNav, surfaceFeature, surfaceEmpty). In dark they
   * equal the page tokens, so the dark theme is unchanged.
   */
  inverseText: string;
  /** Supporting text on a dark panel. */
  inverseTextMuted: string;
  /** Links, small labels and icons on a dark panel. */
  inverseAccent: string;
  /** Chips and secondary controls on a dark panel. */
  inverseControl: string;
  /** Selected and hover fills on a dark panel. */
  inverseSelected: string;
  /** Interactive boundaries on a dark panel; meets 3:1. */
  inverseBorder: string;
  /** Quiet decorative boundaries on a dark panel. */
  inverseBorderSubtle: string;
  /** The focus ring on a dark panel; meets 3:1. */
  inverseFocus: string;
  /** The selected fill on a dark panel (the active nav link). */
  inverseFill: string;
  /** inverseFill under the pointer; keeps accentText at 4.5:1. */
  inverseFillHover: string;
  /** Hero and sign in backdrops: the tinted start of the gradient. */
  backdropGlow: string;
  /** Hero backdrop: the middle stop between backdropGlow and bg. */
  backdropMid: string;
}

export const colors: { dark: ColorTokens; light: ColorTokens } = {
  // Emerald Speakeasy: near black evergreen surfaces, ivory text, sage accents.
  dark: {
    bg: "#101612",
    surface: "#18231C",
    surfaceElevated: "#1E3025",
    surfaceControl: "#18231C",
    surfaceSelected: "#263B2D",
    border: "#647D6B",
    borderSubtle: "#34483A",
    borderHover: "#78B990",
    text: "#F4F1E9",
    textMuted: "#A9B7AD",
    accent: "#237B48",
    accentHover: "#1B663B",
    accentText: "#FFFFFF",
    accentSoft: "#94B3A0",
    focus: "#78B990",
    danger: "#F5716F",
    dangerText: "#2B0605",
    surfaceNav: "#18231C",
    surfaceFeature: "#1E3025",
    surfaceEmpty: "#18231C",
    inverseText: "#F4F1E9",
    inverseTextMuted: "#A9B7AD",
    inverseAccent: "#94B3A0",
    inverseControl: "#18231C",
    inverseSelected: "#263B2D",
    inverseBorder: "#647D6B",
    inverseBorderSubtle: "#34483A",
    inverseFocus: "#78B990",
    inverseFill: "#237B48",
    inverseFillHover: "#1B663B",
    backdropGlow: "#1E3025",
    backdropMid: "#18231C",
  },
  // Emerald Speakeasy light: warm ivory page, porcelain cards, pale sage
  // controls and menus, evergreen text and bottle green fills, with a deep
  // forest nav and footer, forest featured cards and a moss empty state.
  light: {
    bg: "#F7F6EF",
    surface: "#FCFBF6",
    surfaceElevated: "#E8F0E6",
    surfaceControl: "#E6EEE5",
    surfaceSelected: "#D9E6D7",
    border: "#64816C",
    borderSubtle: "#B9CDBB",
    borderHover: "#175A36",
    text: "#173C29",
    textMuted: "#425A4B",
    accent: "#175A36",
    accentHover: "#12472A",
    accentText: "#FFFFFF",
    accentSoft: "#175A36",
    focus: "#175A36",
    danger: "#C4362B",
    dangerText: "#FFFFFF",
    surfaceNav: "#143D2A",
    surfaceFeature: "#244B35",
    surfaceEmpty: "#315A40",
    inverseText: "#F4F1E9",
    inverseTextMuted: "#C5DAC8",
    inverseAccent: "#B9D1BE",
    inverseControl: "#244B35",
    inverseSelected: "#2B5A40",
    inverseBorder: "#8FB09A",
    inverseBorderSubtle: "#2E5A41",
    inverseFocus: "#B9D1BE",
    inverseFill: "#237B48",
    inverseFillHover: "#1B663B",
    backdropGlow: "#D9E6D7",
    backdropMid: "#F0F2E8",
  },
};

export type ThemeName = keyof typeof colors;

export const spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const radii = {
  small: 6,
  medium: 12,
  large: 20,
  full: 9999,
} as const;

export const avatarSize = {
  web: 32,
  mobile: 28,
} as const;

export const breakpoints = {
  mobileNav: 768,
} as const;

export const motion = {
  drawerDurationMs: 200,
} as const;

export interface TypeScaleEntry {
  size: number;
  lineHeight: number;
}

export const typeScale = {
  display: { size: 32, lineHeight: 1.15 },
  heading: { size: 24, lineHeight: 1.2 },
  subheading: { size: 18, lineHeight: 1.3 },
  body: { size: 16, lineHeight: 1.5 },
  bodySmall: { size: 14, lineHeight: 1.45 },
  label: { size: 13, lineHeight: 1.3 },
} as const satisfies Record<string, TypeScaleEntry>;

export const fonts = {
  display: "Fraunces",
  body: "Inter",
  displayFallback: ["Georgia", '"Times New Roman"', "serif"].join(", "),
  bodyFallback: ["ui-sans-serif", "system-ui", "-apple-system", "sans-serif"].join(", "),
} as const;

export interface ContrastPair {
  name: string;
  theme: ThemeName;
  foreground: keyof ColorTokens;
  background: keyof ColorTokens;
  minRatio: number;
}

/** What sits on the dark panels, each checked on every panel and its fills. */
const inversePanels = [
  "surfaceNav",
  "surfaceFeature",
  "surfaceEmpty",
  "inverseControl",
  "inverseSelected",
] as const satisfies ReadonlyArray<keyof ColorTokens>;

const inverseForegrounds = [
  { foreground: "inverseText", minRatio: 4.5 },
  { foreground: "inverseTextMuted", minRatio: 4.5 },
  { foreground: "inverseAccent", minRatio: 4.5 },
  { foreground: "inverseBorder", minRatio: 3 },
  { foreground: "inverseFocus", minRatio: 3 },
] as const satisfies ReadonlyArray<{ foreground: keyof ColorTokens; minRatio: number }>;

const inversePairs: ReadonlyArray<ContrastPair> = (["dark", "light"] as const).flatMap((theme) => [
  ...inversePanels.flatMap((background) =>
    inverseForegrounds
      // A selected fill is its own boundary, as on the page (no border on
      // surfaceSelected pair), so its border is not held to 3:1.
      .filter(
        ({ foreground }) => !(foreground === "inverseBorder" && background === "inverseSelected"),
      )
      .map(({ foreground, minRatio }) => ({
        name: `${foreground} on ${background}`,
        theme,
        foreground,
        background,
        minRatio,
      })),
  ),
  {
    name: "accentText on inverseFill",
    theme,
    foreground: "accentText",
    background: "inverseFill",
    minRatio: 4.5,
  },
  {
    name: "accentText on inverseFillHover",
    theme,
    foreground: "accentText",
    background: "inverseFillHover",
    minRatio: 4.5,
  },
]);

/** Every text/background pair the design system verifies for WCAG AA contrast. Checked by tokens.test.ts. */
export const verifiedContrastPairs: ReadonlyArray<ContrastPair> = [
  { name: "text on bg", theme: "dark", foreground: "text", background: "bg", minRatio: 4.5 },
  { name: "text on bg", theme: "light", foreground: "text", background: "bg", minRatio: 4.5 },
  {
    name: "text on surface",
    theme: "dark",
    foreground: "text",
    background: "surface",
    minRatio: 4.5,
  },
  {
    name: "text on surface",
    theme: "light",
    foreground: "text",
    background: "surface",
    minRatio: 4.5,
  },
  {
    name: "textMuted on bg",
    theme: "dark",
    foreground: "textMuted",
    background: "bg",
    minRatio: 4.5,
  },
  {
    name: "textMuted on bg",
    theme: "light",
    foreground: "textMuted",
    background: "bg",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surface",
    theme: "dark",
    foreground: "textMuted",
    background: "surface",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surface",
    theme: "light",
    foreground: "textMuted",
    background: "surface",
    minRatio: 4.5,
  },
  {
    name: "accentText on accent",
    theme: "dark",
    foreground: "accentText",
    background: "accent",
    minRatio: 4.5,
  },
  {
    name: "accentText on accent",
    theme: "light",
    foreground: "accentText",
    background: "accent",
    minRatio: 4.5,
  },
  {
    name: "dangerText on danger",
    theme: "dark",
    foreground: "dangerText",
    background: "danger",
    minRatio: 4.5,
  },
  {
    name: "dangerText on danger",
    theme: "light",
    foreground: "dangerText",
    background: "danger",
    minRatio: 4.5,
  },
  {
    name: "border on surface",
    theme: "dark",
    foreground: "border",
    background: "surface",
    minRatio: 3,
  },
  {
    name: "border on surface",
    theme: "light",
    foreground: "border",
    background: "surface",
    minRatio: 3,
  },
  {
    name: "focus on surface",
    theme: "dark",
    foreground: "focus",
    background: "surface",
    minRatio: 3,
  },
  {
    name: "focus on surface",
    theme: "light",
    foreground: "focus",
    background: "surface",
    minRatio: 3,
  },
  {
    name: "accentText on accentHover",
    theme: "dark",
    foreground: "accentText",
    background: "accentHover",
    minRatio: 4.5,
  },
  {
    name: "accentText on accentHover",
    theme: "light",
    foreground: "accentText",
    background: "accentHover",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on bg",
    theme: "dark",
    foreground: "accentSoft",
    background: "bg",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on bg",
    theme: "light",
    foreground: "accentSoft",
    background: "bg",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on surface",
    theme: "dark",
    foreground: "accentSoft",
    background: "surface",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on surface",
    theme: "light",
    foreground: "accentSoft",
    background: "surface",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on surfaceElevated",
    theme: "dark",
    foreground: "accentSoft",
    background: "surfaceElevated",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on surfaceElevated",
    theme: "light",
    foreground: "accentSoft",
    background: "surfaceElevated",
    minRatio: 4.5,
  },
  {
    name: "text on surfaceElevated",
    theme: "dark",
    foreground: "text",
    background: "surfaceElevated",
    minRatio: 4.5,
  },
  {
    name: "text on surfaceElevated",
    theme: "light",
    foreground: "text",
    background: "surfaceElevated",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surfaceElevated",
    theme: "dark",
    foreground: "textMuted",
    background: "surfaceElevated",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surfaceElevated",
    theme: "light",
    foreground: "textMuted",
    background: "surfaceElevated",
    minRatio: 4.5,
  },
  {
    name: "text on surfaceSelected",
    theme: "dark",
    foreground: "text",
    background: "surfaceSelected",
    minRatio: 4.5,
  },
  {
    name: "text on surfaceSelected",
    theme: "light",
    foreground: "text",
    background: "surfaceSelected",
    minRatio: 4.5,
  },
  {
    name: "borderHover on surface",
    theme: "dark",
    foreground: "borderHover",
    background: "surface",
    minRatio: 3,
  },
  {
    name: "borderHover on surface",
    theme: "light",
    foreground: "borderHover",
    background: "surface",
    minRatio: 3,
  },
  { name: "focus on bg", theme: "dark", foreground: "focus", background: "bg", minRatio: 3 },
  { name: "focus on bg", theme: "light", foreground: "focus", background: "bg", minRatio: 3 },
  {
    name: "text on surfaceControl",
    theme: "dark",
    foreground: "text",
    background: "surfaceControl",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surfaceControl",
    theme: "dark",
    foreground: "textMuted",
    background: "surfaceControl",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on surfaceControl",
    theme: "dark",
    foreground: "accentSoft",
    background: "surfaceControl",
    minRatio: 4.5,
  },
  {
    name: "border on surfaceControl",
    theme: "dark",
    foreground: "border",
    background: "surfaceControl",
    minRatio: 3,
  },
  {
    name: "focus on surfaceControl",
    theme: "dark",
    foreground: "focus",
    background: "surfaceControl",
    minRatio: 3,
  },
  {
    name: "text on surfaceControl",
    theme: "light",
    foreground: "text",
    background: "surfaceControl",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surfaceControl",
    theme: "light",
    foreground: "textMuted",
    background: "surfaceControl",
    minRatio: 4.5,
  },
  {
    name: "accentSoft on surfaceControl",
    theme: "light",
    foreground: "accentSoft",
    background: "surfaceControl",
    minRatio: 4.5,
  },
  {
    name: "border on surfaceControl",
    theme: "light",
    foreground: "border",
    background: "surfaceControl",
    minRatio: 3,
  },
  {
    name: "focus on surfaceControl",
    theme: "light",
    foreground: "focus",
    background: "surfaceControl",
    minRatio: 3,
  },
  {
    name: "textMuted on surfaceSelected",
    theme: "dark",
    foreground: "textMuted",
    background: "surfaceSelected",
    minRatio: 4.5,
  },
  {
    name: "textMuted on surfaceSelected",
    theme: "light",
    foreground: "textMuted",
    background: "surfaceSelected",
    minRatio: 4.5,
  },
  {
    name: "border on bg",
    theme: "dark",
    foreground: "border",
    background: "bg",
    minRatio: 3,
  },
  {
    name: "border on bg",
    theme: "light",
    foreground: "border",
    background: "bg",
    minRatio: 3,
  },
  ...inversePairs,
];

/**
 * The page tokens as they read on a dark panel (nav, footer, featured card,
 * empty state): each one points at its inverse partner. Mobile uses this for
 * whatever sits inside a panel; web does the same mapping in CSS with the
 * surface-inverse utility (apps/web/src/app/globals.css), so the two lists
 * must stay in step. In dark the inverse tokens equal the page ones, so the
 * result equals the input.
 */
export function inverseColorTokens(theme: ColorTokens): ColorTokens {
  return {
    ...theme,
    text: theme.inverseText,
    textMuted: theme.inverseTextMuted,
    accentSoft: theme.inverseAccent,
    surface: theme.inverseControl,
    surfaceControl: theme.inverseControl,
    surfaceSelected: theme.inverseSelected,
    border: theme.inverseBorder,
    borderSubtle: theme.inverseBorderSubtle,
    borderHover: theme.inverseFocus,
    focus: theme.inverseFocus,
    accent: theme.inverseFill,
    accentHover: theme.inverseFillHover,
  };
}
