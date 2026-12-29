import {
  APPLE_TEAM_ID,
  BRAND_BUNDLE_ID,
  buildAppleAppSiteAssociation,
  sharedAppLinkPathPrefixes,
} from "@bartendingapp/shared";

// Spec 0105 AC-4: iOS fetches this (through Apple's CDN) to let the app open
// shared recipe links, and creator links (spec 0110 AC-16). Static, so pasting the Team ID needs a redeploy. The
// proxy matcher skips dotted paths, so this is never locale redirected.
export const dynamic = "force-static";

export function GET(): Response {
  const body = buildAppleAppSiteAssociation(
    APPLE_TEAM_ID,
    BRAND_BUNDLE_ID,
    sharedAppLinkPathPrefixes(),
  );
  // No partial file while the Team ID is unset.
  return body === null ? new Response(null, { status: 404 }) : Response.json(body);
}
