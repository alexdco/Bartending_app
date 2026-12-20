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
  },
  // Emerald Speakeasy light: warm ivory page, porcelain cards, pale sage
  // controls, evergreen text and the same emerald fills as dark.
  light: {
    bg: "#F7F7F0",
    surface: "#FCFCF8",
    surfaceElevated: "#E8F0E6",
    surfaceControl: "#E6EEE5",
    surfaceSelected: "#DDE9DE",
    border: "#718678",
    borderSubtle: "#C5D4C7",
    borderHover: "#286342",
    text: "#192E24",
    textMuted: "#53665B",
    accent: "#237B48",
    accentHover: "#1C643B",
    accentText: "#FFFFFF",
    accentSoft: "#286342",
    focus: "#286342",
    danger: "#C4362B",
    dangerText: "#FFFFFF",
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

/** Every text/background pair the design system verifies for WCAG AA contrast. Checked by tokens.test.ts. */
export const verifiedContrastPairs: ReadonlyArray<{
  name: string;
  theme: ThemeName;
  foreground: keyof ColorTokens;
  background: keyof ColorTokens;
  minRatio: number;
}> = [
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
];
