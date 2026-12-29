import type { CreatorPage } from "@bartendingapp/shared";

/**
 * Spec 0110 AC-14: ProfilePage JSON-LD whose mainEntity is a Person. Only
 * the screened name, the canonical URL, the public id, and the contributor
 * since date; never a user id or a count that depends on mocktails mode.
 */
export interface CreatorJsonLd {
  readonly "@context": "https://schema.org";
  readonly "@type": "ProfilePage";
  readonly url: string;
  readonly dateCreated: string;
  readonly mainEntity: {
    readonly "@type": "Person";
    readonly name: string;
    readonly url: string;
    readonly identifier: string;
  };
}

export function buildCreatorJsonLd(page: CreatorPage, url: string): CreatorJsonLd | null {
  if (!page.displayName) return null;
  return {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    url,
    dateCreated: page.contributorSince,
    mainEntity: {
      "@type": "Person",
      name: page.displayName,
      url,
      identifier: page.publicId,
    },
  };
}
