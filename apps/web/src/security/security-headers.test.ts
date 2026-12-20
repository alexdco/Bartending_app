import { describe, expect, it } from "vitest";
import { REMOTE_IMAGE_PATTERNS } from "../lib/remote-image-patterns";
import {
  buildContentSecurityPolicy,
  buildSecurityHeaders,
  imageOriginsFrom,
  posthogOrigins,
  type SecurityHeadersInput,
} from "./security-headers";

const production: SecurityHeadersInput = {
  mode: "report-only",
  isDev: false,
  isPreview: false,
  supabaseUrl: "https://ctuzjhhpnkkhooneporu.supabase.co",
  posthogHost: "https://us.i.posthog.com",
  imageHosts: imageOriginsFrom(REMOTE_IMAGE_PATTERNS),
};

function headerMap(input: SecurityHeadersInput): ReadonlyMap<string, string> {
  return new Map(buildSecurityHeaders(input).map(({ key, value }) => [key, value]));
}

function directives(input: SecurityHeadersInput): ReadonlyMap<string, string> {
  return new Map(
    buildContentSecurityPolicy(input)
      .split("; ")
      .map((directive) => {
        const [name = "", ...sources] = directive.split(" ");
        return [name, sources.join(" ")] as const;
      }),
  );
}

describe("buildSecurityHeaders fixed headers (AC-1 to AC-6)", () => {
  const headers = headerMap(production);

  it("sends HSTS for two years with subdomains and no preload", () => {
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
  });

  it("sends nosniff, DENY framing, and the referrer rule", () => {
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("sends exactly the permissions policy", () => {
    expect(headers.get("Permissions-Policy")).toBe(
      "accelerometer=(), camera=(), display-capture=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), midi=(), payment=(), usb=(), browsing-topics=(), fullscreen=(self), web-share=(self), clipboard-write=(self)",
    );
  });

  it("sends COOP same-origin and no COEP", () => {
    expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
    expect(headers.has("Cross-Origin-Embedder-Policy")).toBe(false);
  });
});

describe("buildContentSecurityPolicy production report only (AC-3, AC-7)", () => {
  it("sends only the report only header", () => {
    const headers = headerMap(production);
    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(true);
    expect(headers.has("Content-Security-Policy")).toBe(false);
    expect(buildSecurityHeaders(production)).toHaveLength(7);
  });

  it("matches the directive table", () => {
    const supabase = "https://ctuzjhhpnkkhooneporu.supabase.co";
    expect(Object.fromEntries(directives(production))).toEqual({
      "default-src": "'self'",
      "script-src": "'self' 'unsafe-inline' https://us-assets.i.posthog.com",
      "style-src": "'self' 'unsafe-inline'",
      "img-src": `'self' data: blob: ${supabase} https://www.thecocktaildb.com`,
      "font-src": "'self'",
      "connect-src": `'self' ${supabase} https://us.i.posthog.com https://us-assets.i.posthog.com`,
      "frame-src": "'none'",
      "object-src": "'none'",
      "base-uri": "'self'",
      "form-action": "'self'",
      "frame-ancestors": "'none'",
      "report-uri": "/api/csp-report",
    });
  });

  it("adds both Supabase hosts to img-src when a preview uses another project", () => {
    const imgSrc = directives({ ...production, supabaseUrl: "https://other.supabase.co/" }).get(
      "img-src",
    );
    expect(imgSrc).toContain("https://other.supabase.co");
    expect(imgSrc).toContain("https://ctuzjhhpnkkhooneporu.supabase.co");
  });

  it("fails loudly on a malformed Supabase URL", () => {
    expect(() => buildContentSecurityPolicy({ ...production, supabaseUrl: "nope" })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    );
  });
});

describe("enforce mode (AC-13)", () => {
  const enforced = { ...production, mode: "enforce" } as const;

  it("swaps the header name and adds upgrade-insecure-requests", () => {
    const headers = headerMap(enforced);
    expect(headers.has("Content-Security-Policy")).toBe(true);
    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(false);
    expect(buildContentSecurityPolicy(enforced)).toMatch(/; upgrade-insecure-requests$/);
  });

  it("leaves upgrade-insecure-requests out while report only", () => {
    expect(buildContentSecurityPolicy(production)).not.toContain("upgrade-insecure-requests");
  });
});

describe("posthogOrigins (AC-8)", () => {
  it("adds the US assets host for us.i.posthog.com", () => {
    expect(posthogOrigins("https://us.i.posthog.com")).toEqual({
      connect: ["https://us.i.posthog.com", "https://us-assets.i.posthog.com"],
      script: ["https://us-assets.i.posthog.com"],
    });
  });

  it("treats the legacy app host as US", () => {
    expect(posthogOrigins("https://app.posthog.com").script).toEqual([
      "https://us-assets.i.posthog.com",
    ]);
  });

  it("adds the EU assets host for eu.i.posthog.com", () => {
    expect(posthogOrigins("https://eu.i.posthog.com/")).toEqual({
      connect: ["https://eu.i.posthog.com", "https://eu-assets.i.posthog.com"],
      script: ["https://eu-assets.i.posthog.com"],
    });
  });

  it("uses a reverse proxy host as is for scripts and calls", () => {
    expect(posthogOrigins("https://ph.example.com/ingest")).toEqual({
      connect: ["https://ph.example.com"],
      script: ["https://ph.example.com"],
    });
  });

  it("gives no origin when unset or empty", () => {
    expect(posthogOrigins(undefined)).toEqual({ connect: [], script: [] });
    expect(posthogOrigins("")).toEqual({ connect: [], script: [] });
    expect(buildContentSecurityPolicy({ ...production, posthogHost: undefined })).not.toContain(
      "posthog",
    );
  });
});

describe("environments (AC-9, AC-10)", () => {
  it("adds the Vercel Toolbar set only on previews", () => {
    const preview = directives({ ...production, isPreview: true });
    expect(preview.get("script-src")).toContain("https://vercel.live");
    expect(preview.get("connect-src")).toContain("https://vercel.live wss://ws-us3.pusher.com");
    expect(preview.get("img-src")).toContain("https://vercel.live https://vercel.com");
    expect(preview.get("style-src")).toContain("https://vercel.live");
    expect(preview.get("font-src")).toBe("'self' https://vercel.live https://assets.vercel.com");
    expect(preview.get("frame-src")).toBe("https://vercel.live");
  });

  it("never puts vercel.live, unsafe-eval, or ws: in a production build", () => {
    const policy = buildContentSecurityPolicy(production);
    expect(policy).not.toContain("vercel.live");
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain("ws:");
  });

  it("keeps dev report only even when enforce is set, with the hot reload extras", () => {
    const dev = { ...production, mode: "enforce", isDev: true } as const;
    const headers = headerMap(dev);
    expect(headers.has("Content-Security-Policy-Report-Only")).toBe(true);
    expect(headers.has("Content-Security-Policy")).toBe(false);
    const policy = directives(dev);
    expect(policy.get("script-src")).toContain("'unsafe-eval'");
    expect(policy.get("connect-src")).toMatch(/ ws: wss:$/);
    expect(buildContentSecurityPolicy(dev)).not.toContain("upgrade-insecure-requests");
  });
});
