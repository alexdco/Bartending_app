import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { REMOTE_IMAGE_PATTERNS } from "./src/lib/remote-image-patterns";
import { CSP_MODE } from "./src/security/csp-mode";
import { buildSecurityHeaders, imageOriginsFrom } from "./src/security/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Read here, not from src/lib/supabase-env.ts, so the config stays free of
// app modules. A missing value fails the build.
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!supabaseUrl) {
  throw new Error("Missing required environment variable: NEXT_PUBLIC_SUPABASE_URL");
}

// Security headers and the CSP (spec 0085), computed once at build time, so
// changing any of these env vars needs a rebuild.
const securityHeaders = buildSecurityHeaders({
  mode: CSP_MODE,
  isDev: process.env.NODE_ENV === "development",
  isPreview: process.env.VERCEL_ENV === "preview",
  supabaseUrl,
  posthogHost: process.env.NEXT_PUBLIC_POSTHOG_HOST,
  imageHosts: imageOriginsFrom(REMOTE_IMAGE_PATTERNS),
});

const nextConfig: NextConfig = {
  async headers() {
    return [
      // Every response: pages, /api, /_next, and static files.
      { source: "/:path*", headers: securityHeaders.map((header) => ({ ...header })) },
      // Self hosted script font slices (spec 0050 AC-11). Safe to cache forever:
      // Google's version segment (v54) changes whenever the files do. fonts.css
      // itself keeps the default revalidating cache.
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
