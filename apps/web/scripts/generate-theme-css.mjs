// Generates src/app/theme.generated.css from the shared token module.
// Tailwind v4 has no JS config file to import a TS module into, so this is
// the build step that bridges packages/shared/src/tokens.ts into CSS custom
// properties plus a Tailwind @theme block. Run before dev/build (see package.json).

import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import {
  colors,
  spacing,
  radii,
  typeScale,
  fonts,
  breakpoints,
  motion,
} from "../../../packages/shared/src/tokens.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outPath = resolve(__dirname, "../src/app/theme.generated.css");

// Prettier lowercases hex and reindents nested blocks, so emit its output
// directly; otherwise every regeneration leaves the file dirty in git.
function colorVars(theme, indent = "  ") {
  return Object.entries(theme)
    .map(([name, value]) => `${indent}--color-${kebab(name)}: ${value.toLowerCase()};`)
    .join("\n");
}

function kebab(name) {
  return name.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

// Every color token becomes a Tailwind color utility (bg-surface-elevated, ...).
const colorThemeVars = Object.keys(colors.dark)
  .map(kebab)
  .map((name) => `  --color-${name}: var(--color-${name});`)
  .join("\n");

// Print is light on white, so the dark panels (nav, footer, featured cards,
// empty state) print as white with the page's own text and boundaries.
const printColors = {
  ...colors.light,
  bg: "#ffffff",
  surface: "#ffffff",
  surfaceNav: "#ffffff",
  surfaceFeature: "#ffffff",
  surfaceEmpty: "#ffffff",
  inverseText: colors.light.text,
  inverseTextMuted: colors.light.textMuted,
  inverseAccent: colors.light.accentSoft,
  inverseControl: colors.light.surfaceControl,
  inverseSelected: colors.light.surfaceSelected,
  inverseBorder: colors.light.border,
  inverseBorderSubtle: colors.light.borderSubtle,
  inverseFocus: colors.light.focus,
  inverseFill: colors.light.accent,
  inverseFillHover: colors.light.accentHover,
};

const spacingVars = Object.entries(spacing)
  .map(([name, value]) => `  --spacing-${kebab(name)}: ${value}px;`)
  .join("\n");

const radiiVars = Object.entries(radii)
  .map(([name, value]) => `  --radius-${kebab(name)}: ${value === 9999 ? "9999px" : `${value}px`};`)
  .join("\n");

const typeSizeVars = Object.entries(typeScale)
  .map(([name, { size }]) => `  --text-${kebab(name)}: ${size}px;`)
  .join("\n");

const typeLineHeightVars = Object.entries(typeScale)
  .map(([name, { lineHeight }]) => `  --leading-${kebab(name)}: ${lineHeight};`)
  .join("\n");

// Tailwind v4 only creates text-<role> and leading-<role> utilities for keys
// registered in @theme. The paired --text-<role>--line-height gives a bare
// text-<role> its token line height, so locale overrides of --leading-* (the
// :root:lang(hi) block in globals.css) reach every sized element.
const typeThemeVars = Object.keys(typeScale)
  .map(kebab)
  .map((role) =>
    [
      `  --text-${role}: var(--text-${role});`,
      `  --text-${role}--line-height: var(--leading-${role});`,
      `  --leading-${role}: var(--leading-${role});`,
    ].join("\n"),
  )
  .join("\n");

const css = `/* GENERATED FILE. Do not edit by hand.
   Source: packages/shared/src/tokens.ts
   Regenerate: pnpm --filter web run generate-theme (runs automatically before dev/build) */

:root {
${colorVars(colors.dark)}
${spacingVars}
${radiiVars}
${typeSizeVars}
${typeLineHeightVars}
  --font-display-fallback: "${fonts.display}", ${fonts.displayFallback};
  --font-body-fallback: "${fonts.body}", ${fonts.bodyFallback};
  --font-display: var(--font-display-loaded), var(--font-display-fallback);
  --font-body: var(--font-body-loaded), var(--font-body-fallback);
}

@media (prefers-color-scheme: light) {
  :root:not([data-theme="dark"]) {
${colorVars(colors.light, "    ")}
  }
}

:root[data-theme="light"] {
${colorVars(colors.light)}
}

:root[data-theme="dark"] {
${colorVars(colors.dark)}
}

/* Spec 0071 AC-7: print is always dark text on white, whatever the screen
   theme. Last, and as specific as the data-theme blocks, so it wins in print. */
@media print {
  :root,
  :root[data-theme] {
${colorVars(printColors, "    ")}
    color-scheme: light;
  }
}

@theme inline {
${colorThemeVars}

  --spacing-half: var(--spacing-half);
  --spacing-one: var(--spacing-one);
  --spacing-two: var(--spacing-two);
  --spacing-three: var(--spacing-three);
  --spacing-four: var(--spacing-four);
  --spacing-five: var(--spacing-five);
  --spacing-six: var(--spacing-six);

  --radius-small: var(--radius-small);
  --radius-medium: var(--radius-medium);
  --radius-large: var(--radius-large);
  --radius-full: var(--radius-full);

${typeThemeVars}

  --font-display: var(--font-display);
  --font-body: var(--font-body);

  --breakpoint-md: ${breakpoints.mobileNav}px;
  --duration-drawer: ${motion.drawerDurationMs}ms;
}
`;

writeFileSync(outPath, css, "utf8");
console.log(`Wrote ${outPath}`);
