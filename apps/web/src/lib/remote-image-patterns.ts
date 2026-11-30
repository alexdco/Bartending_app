// Every remote image host the web app loads (next.config.ts `images`), kept
// here so the recipe card route can reuse it as its photo fetch allowlist
// (spec 0071 Key invariants): one list, so the two never drift.

export interface RemoteImagePattern {
  readonly protocol: "https";
  readonly hostname: string;
  /** A path prefix ending in `/**`, or unset for any path on the host. */
  readonly pathname?: string;
}

export const REMOTE_IMAGE_PATTERNS: readonly RemoteImagePattern[] = [
  {
    protocol: "https",
    hostname: "www.thecocktaildb.com",
  },
  {
    // User comment photos (spec 0032), resized on the fly by next/image.
    protocol: "https",
    hostname: "ctuzjhhpnkkhooneporu.supabase.co",
    pathname: "/storage/v1/object/public/comment-photos/**",
  },
  {
    // Signed comment photo addresses (spec 0067). `search` stays unset so
    // the token query string is allowed.
    protocol: "https",
    hostname: "ctuzjhhpnkkhooneporu.supabase.co",
    pathname: "/storage/v1/object/sign/comment-photos/**",
  },
  {
    // Self hosted recipe images (spec 0041). Heroes go through the
    // optimizer; cards are already 400px and render unoptimized.
    protocol: "https",
    hostname: "ctuzjhhpnkkhooneporu.supabase.co",
    pathname: "/storage/v1/object/public/recipe-images/**",
  },
];

function matchesPath(pattern: string | undefined, pathname: string): boolean {
  if (pattern === undefined) {
    return true;
  }
  return pattern.endsWith("/**") ? pathname.startsWith(pattern.slice(0, -2)) : pathname === pattern;
}

/**
 * True only for an `https:` URL whose host (and path, where the pattern names
 * one) matches an allowlisted pattern. Blocks SSRF from a stored hotlink
 * (spec 0064) pointing the card route at an address of an attacker's choosing.
 */
export function isAllowedRemoteImageUrl(
  url: string,
  patterns: readonly RemoteImagePattern[] = REMOTE_IMAGE_PATTERNS,
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.port !== "" || parsed.username || parsed.password) {
    return false;
  }
  return patterns.some(
    (pattern) =>
      parsed.hostname === pattern.hostname && matchesPath(pattern.pathname, parsed.pathname),
  );
}
