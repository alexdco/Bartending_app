import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { colors } from "../packages/shared/src/tokens";
import {
  BACKGROUND_OUTPUT,
  CHARCOAL,
  FAVICON_OUTPUT,
  ICON_BUNDLE,
  LAYER_IDS,
  OUTPUTS,
  SOURCES,
  SVG_OUTPUT,
  TILE_TOP,
  buildIconJson,
  extractLayers,
  packIco,
  srgbString,
} from "./generate-icons.mjs";

// The cross machine check for `pnpm icons` (spec 0037, AC-7; spec 0057,
// AC-7 to AC-9): bytes may differ across libvips builds, so this checks
// sizes, framing, colors, and the bundle shape instead.

const ROOT = join(__dirname, "..");
const read = (path: string) => readFileSync(join(ROOT, path));
const readText = (path: string) => read(path).toString();

async function rgba(path: string) {
  return sharp(read(path)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

/** Bounding box of pixels with alpha above `threshold`. */
function opaqueBox(data: Buffer, width: number, height: number, threshold = 8) {
  const points = Array.from({ length: width * height }, (_, index) => index).filter(
    (index) => data[index * 4 + 3] > threshold,
  );
  const xs = points.map((index) => index % width);
  const ys = points.map((index) => Math.floor(index / width));
  return {
    count: points.length,
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

const hexChannels = (hex: string) =>
  [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

// WCAG relative luminance and contrast ratio.
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

const pathData = (source: string) => [...source.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);

type Output = { path: string; size: number; opaque: boolean };

describe("generated icons", () => {
  it("uses the dark token colors for the gradient tile", () => {
    expect(CHARCOAL.toLowerCase()).toBe(colors.dark.bg.toLowerCase());
    expect(TILE_TOP.toLowerCase()).toBe(colors.dark.surfaceElevated.toLowerCase());
  });

  it.each(OUTPUTS as Output[])("$path is $size px square", async ({ path, size, opaque }) => {
    const meta = await sharp(read(path)).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["png", size, size]);
    const { data } = await rgba(path);
    expect(data[3]).toBe(opaque ? 255 : 0);
  });

  it("writes an opaque gradient Android background, lighter at the top", async () => {
    const { data, info } = await rgba(BACKGROUND_OUTPUT.path);
    expect([info.width, info.height]).toEqual([BACKGROUND_OUTPUT.size, BACKGROUND_OUTPUT.size]);
    const bottom = info.width * (info.height - 1) * 4;
    const near = (pixel: number, hex: string) =>
      hexChannels(hex).every((channel, i) => Math.abs(data[pixel + i] - channel) <= 2);
    expect(data[3]).toBe(255);
    expect(near(0, TILE_TOP)).toBe(true);
    expect(near(bottom, CHARCOAL)).toBe(true);
  });

  it("keeps the adaptive foreground inside Android's 66 of 108 safe zone", async () => {
    const { data, info } = await rgba("apps/mobile/assets/images/android-icon-foreground.png");
    const inset = (info.width * (1 - 66 / 108)) / 2;
    const box = opaqueBox(data, info.width, info.height);
    expect(box.left).toBeGreaterThanOrEqual(inset);
    expect(box.top).toBeGreaterThanOrEqual(inset);
    expect(box.right).toBeLessThanOrEqual(info.width - inset);
    expect(box.bottom).toBeLessThanOrEqual(info.height - inset);
  });

  it("draws a solid white themed icon silhouette", async () => {
    const { data, info } = await rgba("apps/mobile/assets/images/android-icon-monochrome.png");
    const box = opaqueBox(data, info.width, info.height, 127);
    // About 12.7k of 186.6k pixels today; a broken derivation lands far outside.
    expect(box.count).toBeGreaterThan(10_000);
    expect(box.count).toBeLessThan(16_000);
  });

  it("packs 16, 32, and 48 px PNGs into favicon.ico", async () => {
    const ico = read(FAVICON_OUTPUT.path);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(FAVICON_OUTPUT.sizes.length);

    const sizes = await Promise.all(
      FAVICON_OUTPUT.sizes.map(async (size: number, index: number) => {
        const entry = 6 + index * 16;
        const length = ico.readUInt32LE(entry + 8);
        const offset = ico.readUInt32LE(entry + 12);
        const meta = await sharp(ico.subarray(offset, offset + length)).metadata();
        return [ico.readUInt8(entry), meta.width, meta.height];
      }),
    );
    expect(sizes).toEqual(FAVICON_OUTPUT.sizes.map((size: number) => [size, size, size]));
  });

  it("copies the small mark to icon.svg unchanged", () => {
    expect(readText(SVG_OUTPUT)).toBe(readText(SOURCES.small));
  });
});

describe("source marks", () => {
  const detailed = readText(SOURCES.detailed);

  it("has the four named layer groups", () => {
    expect(extractLayers(detailed).ok).toBe(true);
  });

  it("reports a missing group, so `pnpm icons` exits 1", () => {
    const withoutGarnish = detailed.replace('<g id="garnish">', '<g id="lime">');
    expect(extractLayers(withoutGarnish)).toEqual({ ok: false, missing: ["garnish"] });
  });

  it("keeps every layer inside the 4 to 20 box of the 24 unit viewBox", async () => {
    // Rendered at 10 px per unit, so the box is pixels 40 to 200.
    const svg = detailed
      .replace(/width="24"/, 'width="240"')
      .replace(/height="24"/, 'height="240"');
    const { data, info } = await sharp(Buffer.from(svg))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const box = opaqueBox(data, info.width, info.height);
    expect(box.left).toBeGreaterThanOrEqual(39);
    expect(box.top).toBeGreaterThanOrEqual(39);
    expect(box.right).toBeLessThanOrEqual(200);
    expect(box.bottom).toBeLessThanOrEqual(200);
  });

  it("gives the glass at least 3:1 contrast on both gradient stops", () => {
    const layers = extractLayers(detailed);
    const glass = layers.ok ? layers.layers.find(({ id }) => id === "glass")?.content : undefined;
    const fill = glass?.match(/fill="(#[0-9A-Fa-f]{6})"/)?.[1] ?? "";
    expect(fill).not.toBe("");
    expect(contrast(fill, TILE_TOP)).toBeGreaterThanOrEqual(3);
    expect(contrast(fill, CHARCOAL)).toBeGreaterThanOrEqual(3);
  });

  it("matches the web header logo and the OG image glass to the small mark", () => {
    const small = pathData(readText(SOURCES.small));
    expect(small).toHaveLength(2);
    expect(pathData(readText("apps/web/src/components/site-logo.tsx"))).toEqual(small);
    expect(pathData(readText("apps/web/src/app/[locale]/opengraph-image.tsx"))).toEqual(small);
  });
});

describe("Icon Composer bundle", () => {
  const iconJson = JSON.parse(readText(`${ICON_BUNDLE}/icon.json`));

  it("is what the generator builds", () => {
    expect(iconJson).toEqual(buildIconJson());
  });

  it("lists one group per layer, front to back, each image present in Assets", () => {
    const names = iconJson.groups.map(
      (group: { layers: { "image-name": string }[] }) => group.layers[0]["image-name"],
    );
    expect(names).toEqual([...LAYER_IDS].reverse().map((id) => `${id}.svg`));
    names.forEach((name: string) => {
      expect(existsSync(join(ROOT, ICON_BUNDLE, "Assets", name))).toBe(true);
    });
  });

  it("fills with the tile gradient, top to bottom, as sRGB strings", () => {
    expect(iconJson.fill["linear-gradient"]).toEqual([
      "srgb:0.11765,0.18824,0.14510,1.00000",
      "srgb:0.06275,0.08627,0.07059,1.00000",
    ]);
    expect(srgbString("#FFFFFF")).toBe("srgb:1.00000,1.00000,1.00000,1.00000");
  });

  it("frames every layer on the same 1024 canvas", () => {
    LAYER_IDS.forEach((id) => {
      const svg = readText(`${ICON_BUNDLE}/Assets/${id}.svg`);
      expect(svg).toContain('width="1024"');
      expect(svg).toContain('height="1024"');
      expect(svg).toMatch(/viewBox="-1\.333\d* -1\.333\d* 26\.666\d* 26\.666\d*"/);
    });
  });
});

describe("packIco", () => {
  it("writes the header, one entry per image, and 0 for a 256 px size", () => {
    const ico = packIco([
      { size: 16, data: Buffer.from([1, 2]) },
      { size: 256, data: Buffer.from([3]) },
    ]);
    expect([ico.readUInt16LE(0), ico.readUInt16LE(2), ico.readUInt16LE(4)]).toEqual([0, 1, 2]);
    expect([ico.readUInt8(6), ico.readUInt32LE(6 + 8), ico.readUInt32LE(6 + 12)]).toEqual([
      16, 2, 38,
    ]);
    expect([ico.readUInt8(22), ico.readUInt32LE(22 + 8), ico.readUInt32LE(22 + 12)]).toEqual([
      0, 1, 40,
    ]);
    expect([...ico.subarray(38)]).toEqual([1, 2, 3]);
  });
});
