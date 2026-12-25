// Security headers for every response (spec 0085), built once at config load
// by next.config.ts. Pure: every input is passed in, nothing reads
// process.env here. next.config.ts imports this file by relative path, so it
// (and anything it imports) must avoid the `@/` alias and `server-only`.
//
// A new browser side origin (a script, API, or image host) must be added here,
// or it breaks once the CSP is enforced. Image hosts come from
// REMOTE_IMAGE_PATTERNS, so adding a host there updates img-src too.

import type { CspMode } from "./csp-mode";

export interface SecurityHeadersInput {
  readonly mode: CspMode;
  readonly isDev: boolean;
  readonly isPreview: boolean;
  readonly supabaseUrl: string;
  readonly posthogHost: string | undefined;
  /** Image origins such as `https://www.thecocktaildb.com`; duplicates are fine. */
  readonly imageHosts: readonly string[];
}

export interface HeaderEntry {
  readonly key: string;
  readonly value: string;
}

export interface PosthogOrigins {
  /** Origins the browser calls (connect-src). */
  readonly connect: readonly string[];
  /** Origins posthog-js loads scripts from (script-src). */
  readonly script: readonly string[];
}

export const CSP_REPORT_PATH = "/api/csp-report";

const FIXED_HEADERS: readonly HeaderEntry[] = [
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value:
      "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), " +
      "magnetometer=(), microphone=(), midi=(), payment=(), usb=(), browsing-topics=(), " +
      "fullscreen=(self), web-share=(self), clipboard-write=(self)",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

// PostHog cloud API hosts and the sibling host posthog-js loads its remote
// config and lazy extensions from. The legacy app host is US.
const POSTHOG_CLOUD_ASSETS: Readonly<Record<string, string>> = {
  "us.i.posthog.com": "https://us-assets.i.posthog.com",
  "app.posthog.com": "https://us-assets.i.posthog.com",
  "eu.i.posthog.com": "https://eu-assets.i.posthog.com",
};

// Vercel Toolbar sources on preview deployments, per Vercel's toolbar CSP doc
// (checked 2026-12-20). data: and blob: images and inline styles are already
// allowed by the base policy.
const VERCEL_TOOLBAR: Readonly<Record<string, readonly string[]>> = {
  "script-src": ["https://vercel.live"],
  "connect-src": ["https://vercel.live", "wss://ws-us3.pusher.com"],
  "img-src": ["https://vercel.live", "https://vercel.com"],
  "style-src": ["https://vercel.live"],
  "font-src": ["https://vercel.live", "https://assets.vercel.com"],
  "frame-src": ["https://vercel.live"],
};

// next dev only: eval for React refresh, websockets for hot reload.
const DEV_EXTRAS: Readonly<Record<string, readonly string[]>> = {
  "script-src": ["'unsafe-eval'"],
  "connect-src": ["ws:", "wss:"],
};

function unique(values: readonly string[]): readonly string[] {
  return [...new Set(values)];
}

/** The origin of an absolute URL; throws on a malformed value so a bad env var fails the build. */
function originOf(name: string, url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    throw new Error(`${name} is not an absolute URL: ${url}`);
  }
}

/** Unique `https://` origins of the remote image patterns. */
export function imageOriginsFrom(
  patterns: readonly { readonly hostname: string }[],
): readonly string[] {
  return unique(patterns.map((pattern) => `https://${pattern.hostname}`));
}

/**
 * PostHog origins for NEXT_PUBLIC_POSTHOG_HOST (AC-8). Cloud hosts add their
 * assets sibling to both lists; any other host (a reverse proxy) is used as is
 * for both. Unset or empty gives none.
 */
export function posthogOrigins(host: string | undefined): PosthogOrigins {
  if (!host) {
    return { connect: [], script: [] };
  }
  const api = originOf("NEXT_PUBLIC_POSTHOG_HOST", host);
  const assets = POSTHOG_CLOUD_ASSETS[new URL(api).hostname];
  return assets === undefined
    ? { connect: [api], script: [api] }
    : { connect: [api, assets], script: [assets] };
}

export function effectiveCspMode(input: Pick<SecurityHeadersInput, "mode" | "isDev">): CspMode {
  return input.isDev ? "report-only" : input.mode;
}

function withExtras(
  directive: string,
  sources: readonly string[],
  extras: readonly Readonly<Record<string, readonly string[]>>[],
): readonly string[] {
  return unique([...sources, ...extras.flatMap((set) => set[directive] ?? [])]);
}

/** The CSP header value: directives joined by `; ` (AC-7 to AC-10, AC-13). */
export function buildContentSecurityPolicy(input: SecurityHeadersInput): string {
  const supabase = originOf("NEXT_PUBLIC_SUPABASE_URL", input.supabaseUrl);
  const posthog = posthogOrigins(input.posthogHost);
  const extras = [
    ...(input.isPreview ? [VERCEL_TOOLBAR] : []),
    ...(input.isDev ? [DEV_EXTRAS] : []),
  ];

  const base: readonly (readonly [string, readonly string[]])[] = [
    ["default-src", ["'self'"]],
    ["script-src", ["'self'", "'unsafe-inline'", ...posthog.script]],
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", supabase, ...input.imageHosts]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", supabase, ...posthog.connect]],
    ["frame-src", []],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
    ["report-uri", [CSP_REPORT_PATH]],
  ];

  const directives = base.map(([name, sources]) => {
    const all = withExtras(name, sources, extras);
    // frame-src is 'none' unless an extra (the preview toolbar) allows a frame.
    return `${name} ${all.length === 0 ? "'none'" : all.join(" ")}`;
  });

  const enforced = effectiveCspMode(input) === "enforce";
  return [...directives, ...(enforced ? ["upgrade-insecure-requests"] : [])].join("; ");
}

/** The six fixed headers plus exactly one CSP header (AC-1 to AC-7). */
export function buildSecurityHeaders(input: SecurityHeadersInput): readonly HeaderEntry[] {
  const key =
    effectiveCspMode(input) === "enforce"
      ? "Content-Security-Policy"
      : "Content-Security-Policy-Report-Only";
  return [...FIXED_HEADERS, { key, value: buildContentSecurityPolicy(input) }];
}
