// Public share links for things a signed in owner can share read only:
// collections (`/c/{token}`, spec 0073) and party plans (`/p/{token}`,
// spec 0089). Both use the same 22 character base64url token.
// Spec: docs/specs/0089-party-plan-sharing/index.md

import type { Locale } from "./locale";
import { absoluteUrl, localizedPath } from "./seo";

/** The path segment each shared thing lives under. */
export type ShareKind = "c" | "p";

const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

/** The same shape the database accepts; anything else is a 404 without a request. */
export function isShareToken(value: string): boolean {
  return SHARE_TOKEN_PATTERN.test(value);
}

/** `{site origin}/{locale}/{kind}/{token}`. */
export function buildShareUrl(
  origin: string,
  locale: Locale,
  kind: ShareKind,
  token: string,
): string {
  return absoluteUrl(origin, localizedPath(locale, `/${kind}/${token}`));
}

/** Spec 0089 AC-1: `{site origin}/{locale}/p/{token}`. */
export function buildPartyPlanShareUrl(origin: string, locale: Locale, token: string): string {
  return buildShareUrl(origin, locale, "p", token);
}
