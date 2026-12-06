import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { REMOTE_IMAGE_PATTERNS } from "./src/lib/remote-image-patterns";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  // Self hosted script font slices (spec 0050 AC-11). Safe to cache forever:
  // Google's version segment (v54) changes whenever the files do. fonts.css
  // itself keeps the default revalidating cache.
  async headers() {
    return [
      {
        source: "/fonts/:dir/:family/:version/:file*",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      // Spec 0086 AC-1: browsers always check for a new offline worker.
      {
        source: "/sw.js",
        headers: [{ key: "Cache-Control", value: "no-cache" }],
      },
    ];
  },
  images: {
    // One list, shared with the recipe card's photo fetch allowlist (spec 0071).
    remotePatterns: REMOTE_IMAGE_PATTERNS.map((pattern) => ({ ...pattern })),
  },
  // The recipe card renders on demand (spec 0071), so its display fonts must
  // ship with that function on Vercel; the site card renders at build time.
  outputFileTracingIncludes: {
    "/*/recipes/**": ["./src/assets/fonts/**/*"],
  },
};

export default withNextIntl(nextConfig);
