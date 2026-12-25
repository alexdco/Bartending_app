// Renders every web and Expo icon, plus the iOS Icon Composer `.icon` bundle,
// from two source SVGs (spec 0037, AC-7; spec 0057, AC-7 and AC-8):
//   assets/brand/mark.svg        the detailed, layered coupe (large outputs)
//   assets/brand/mark-small.svg  the simple silhouette (favicons, monochrome)
// Run with `pnpm icons` after changing either; never edit the outputs by
// hand. Output is deterministic on one machine (fixed sizes, no metadata);
// bytes may differ across libvips builds, so the cross machine check is the
// pixel test in generate-icons.test.ts, not a byte diff.

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

export const SOURCES = {
  detailed: "assets/brand/mark.svg",
  small: "assets/brand/mark-small.svg",
};

// Mirrors colors.dark.bg in packages/shared/src/tokens.ts.
export const CHARCOAL = "#101612";
// Mirrors colors.dark.surfaceElevated: the top stop of the icon tile. Not
// surfaceSelected (#263B2D), where the glass falls under 3:1 (2.94:1).
export const TILE_TOP = "#1E3025";

// The detailed mark's named groups, bottom to top. `pnpm icons` fails if any
// is missing; they become the `.icon` bundle's layers.
export const LAYER_IDS = ["glass", "liquid", "rim", "garnish"];

// The glass spans 4..20 of the 24 unit viewBox, centered on 12.
const MARK_CENTER = 12;
const MARK_SIZE = 16;

// How much of the canvas the glass fills, per use.
export const FILL = {
  tight: 0.8, // favicons: small sizes need every pixel
  comfortable: 0.6, // app icons on the gradient tile, and the `.icon` canvas
  maskable: 0.5, // stays inside the 80% maskable safe zone
  adaptive: 0.4, // stays inside Android's 66dp of 108dp safe zone
  full: 0.95, // splash and the animated splash image
};

/**
 * Every generated PNG: path from the repo root, source mark, square size in
 * pixels, framing, and whether it sits on the gradient tile.
 */
export const OUTPUTS = [
  {
    path: "apps/web/src/app/apple-icon.png",
    source: "detailed",
    size: 180,
    fill: "comfortable",
    opaque: true,
  },
  {
    path: "apps/web/public/icons/icon-192.png",
    source: "detailed",
    size: 192,
    fill: "comfortable",
    opaque: true,
  },
  {
    path: "apps/web/public/icons/icon-512.png",
    source: "detailed",
    size: 512,
    fill: "comfortable",
    opaque: true,
  },
  {
    path: "apps/web/public/icons/icon-maskable-512.png",
    source: "detailed",
    size: 512,
    fill: "maskable",
    opaque: true,
  },
  {
    path: "apps/mobile/assets/images/icon.png",
    source: "detailed",
    size: 1024,
    fill: "comfortable",
    opaque: true,
  },
  {
    path: "apps/mobile/assets/images/favicon.png",
    source: "small",
    size: 48,
    fill: "tight",
    opaque: true,
  },
  {
    path: "apps/mobile/assets/images/android-icon-foreground.png",
    source: "detailed",
    size: 512,
    fill: "adaptive",
    opaque: false,
  },
  {
    path: "apps/mobile/assets/images/android-icon-monochrome.png",
    source: "small",
    size: 432,
    fill: "adaptive",
    opaque: false,
    monochrome: true,
  },
  {
    path: "apps/mobile/assets/images/splash-icon.png",
    source: "detailed",
    size: 228,
    fill: "full",
    opaque: false,
  },
  {
    path: "apps/mobile/assets/images/brand-mark.png",
    source: "detailed",
    size: 228,
    fill: "full",
    opaque: false,
  },
];

export const BACKGROUND_OUTPUT = {
  path: "apps/mobile/assets/images/android-icon-background.png",
  size: 512,
};

export const FAVICON_OUTPUT = { path: "apps/web/src/app/favicon.ico", sizes: [16, 32, 48] };

// The web `icon.svg` is a copy of the small mark.
export const SVG_OUTPUT = "apps/web/src/app/icon.svg";

// The iOS Icon Composer bundle (`ios.icon` in app.json).
export const ICON_BUNDLE = "apps/mobile/assets/app.icon";
export const ICON_CANVAS = 1024;

function frame(svg, size, fill) {
  const box = MARK_SIZE / FILL[fill];
  const origin = MARK_CENTER - box / 2;
  return svg
    .replace(/width="[^"]*"/, `width="${size}"`)
    .replace(/height="[^"]*"/, `height="${size}"`)
    .replace(/viewBox="[^"]*"/, `viewBox="${origin} ${origin} ${box} ${box}"`);
}

/**
 * The inner markup of each named layer group in the detailed mark. Returns
 * `{ ok: false, missing }` when any of LAYER_IDS is absent.
 */
export function extractLayers(svg) {
  const found = LAYER_IDS.map((id) => {
    const match = svg.match(new RegExp(`<g id="${id}">([\\s\\S]*?)</g>`));
    return { id, content: match ? match[1].trim() : null };
  });
  const missing = found.filter(({ content }) => content === null).map(({ id }) => id);
  return missing.length > 0 ? { ok: false, missing } : { ok: true, layers: found };
}

/** One standalone layer SVG on the shared 1024 canvas, glass at 0.6 fill. */
export const layerSvg = (content) =>
  frame(
    `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">\n  ${content}\n</svg>\n`,
    ICON_CANVAS,
    "comfortable",
  );

/** `#RRGGBB` as an Icon Composer color string, `srgb:r,g,b,a`. */
export const srgbString = (hex) => {
  const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
  return `srgb:${[...channels, 1].map((value) => value.toFixed(5)).join(",")}`;
};

/**
 * The bundle's `icon.json`. Icon Composer lists groups front to back (the
 * first group renders topmost), so the bottom to top LAYER_IDS are reversed.
 * Default glass and shadow settings; no fill specializations, so dark and
 * tinted are Apple's automatic versions.
 */
export const buildIconJson = () => ({
  fill: { "linear-gradient": [srgbString(TILE_TOP), srgbString(CHARCOAL)] },
  groups: [...LAYER_IDS].reverse().map((id) => ({
    layers: [{ "image-name": `${id}.svg`, name: id }],
  })),
  "supported-platforms": { squares: "shared" },
});

const png = (image) => image.png({ compressionLevel: 9, adaptiveFiltering: false }).toBuffer();

/** The vertical two stop gradient tile, rendered at `size`. */
export const tileSvg = (size) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><defs><linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TILE_TOP}"/><stop offset="1" stop-color="${CHARCOAL}"/></linearGradient></defs><rect width="${size}" height="${size}" fill="url(#tile)"/></svg>`;

const gradientTile = (size) => sharp(Buffer.from(tileSvg(size))).ensureAlpha();

async function renderMark(svg, size, fill) {
  return sharp(Buffer.from(frame(svg, size, fill)))
    .ensureAlpha()
    .png()
    .toBuffer();
}

// White silhouette for Android themed icons: the green glass becomes white,
// the charcoal rim line becomes a transparent gap. Works because the small
// mark holds only green and charcoal.
async function toMonochrome(markPng) {
  const { data, info } = await sharp(markPng).raw().toBuffer({ resolveWithObject: true });
  const out = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const green = data[i + 1];
    const glassShare = Math.min(1, Math.max(0, (green - 0x12) / (0x76 - 0x12)));
    out[i] = 255;
    out[i + 1] = 255;
    out[i + 2] = 255;
    out[i + 3] = Math.round(data[i + 3] * glassShare);
  }
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } });
}

async function renderOutput(svg, { size, fill, opaque, monochrome }) {
  const mark = await renderMark(svg, size, fill);
  if (monochrome) return png(await toMonochrome(mark));
  if (opaque) return png(gradientTile(size).composite([{ input: mark }]));
  return png(sharp(mark));
}

// ICO container holding PNG images: a 6 byte header, then one 16 byte
// directory entry per image (all little endian; a size byte of 0 means 256).
export function packIco(images) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);

  const offsets = images.reduce(
    (acc, { data }) => [...acc, acc.at(-1) + data.length],
    [6 + 16 * images.length],
  );

  const entries = images.map(({ size, data }, index) => {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(data.length, 8);
    entry.writeUInt32LE(offsets[index], 12);
    return entry;
  });

  return Buffer.concat([header, ...entries, ...images.map(({ data }) => data)]);
}

async function write(path, data) {
  const target = join(ROOT, path);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, data);
  console.log(`wrote ${path}`);
}

async function main() {
  const svgs = {
    detailed: await readFile(join(ROOT, SOURCES.detailed), "utf8"),
    small: await readFile(join(ROOT, SOURCES.small), "utf8"),
  };

  const layers = extractLayers(svgs.detailed);
  if (!layers.ok) {
    console.error(
      `${SOURCES.detailed} is missing the layer group(s): ${layers.missing.join(", ")}`,
    );
    process.exit(1);
  }

  await write(SVG_OUTPUT, svgs.small);

  for (const output of OUTPUTS) {
    await write(output.path, await renderOutput(svgs[output.source], output));
  }

  await write(BACKGROUND_OUTPUT.path, await png(gradientTile(BACKGROUND_OUTPUT.size)));

  const favicons = await Promise.all(
    FAVICON_OUTPUT.sizes.map(async (size) => ({
      size,
      data: await renderOutput(svgs.small, { size, fill: "tight", opaque: true }),
    })),
  );
  await write(FAVICON_OUTPUT.path, packIco(favicons));

  // Rebuild the bundle from scratch so a renamed layer leaves no stale file.
  await rm(join(ROOT, ICON_BUNDLE), { recursive: true, force: true });
  for (const { id, content } of layers.layers) {
    await write(`${ICON_BUNDLE}/Assets/${id}.svg`, layerSvg(content));
  }
  await write(`${ICON_BUNDLE}/icon.json`, `${JSON.stringify(buildIconJson(), null, 2)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  await main();
}
