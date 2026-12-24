import { ANDROID_CERT_FINGERPRINTS, BRAND_BUNDLE_ID, buildAssetLinks } from "@bartendingapp/shared";

// Spec 0105 AC-4: Android checks this at install to verify the app's App
// Links. Static, so pasting a fingerprint needs a redeploy. The proxy matcher
// skips dotted paths, so this is never locale redirected.
export const dynamic = "force-static";

export function GET(): Response {
  const body = buildAssetLinks(BRAND_BUNDLE_ID, ANDROID_CERT_FINGERPRINTS);
  // No partial file while no fingerprint is set.
  return body === null ? new Response(null, { status: 404 }) : Response.json(body);
}
