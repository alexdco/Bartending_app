// The shape of one locale's store listing, for the App Store and Google Play.
// Each locale module under this folder exports one of these; `index.ts`
// collects them. Spec: docs/specs/0057-store-listing-app-icon/index.md

export const LISTING_LOCALES = ["en", "es", "pt", "fr", "ja", "zh"] as const;

/** Our app locale code, also the web URL path segment. */
export type ListingLocale = (typeof LISTING_LOCALES)[number];

export type AppStoreLocale = "en-US" | "es-MX" | "pt-BR" | "fr-FR" | "ja" | "zh-Hans";

export type PlayLocale = "en-US" | "es-419" | "pt-BR" | "fr-FR" | "ja-JP" | "zh-CN";

export interface AppStoreListing {
  readonly locale: AppStoreLocale;
  readonly name: string;
  readonly subtitle: string;
  readonly keywords: readonly string[];
  readonly promotionalText: string;
  readonly description: string;
}

export interface PlayListing {
  readonly locale: PlayLocale;
  readonly title: string;
  readonly shortDescription: string;
  readonly fullDescription: string;
}

export interface StoreListing {
  readonly locale: ListingLocale;
  /** The closing line both descriptions end with. */
  readonly ageLine: string;
  /** Shared by both stores (Play caps release notes at 500). */
  readonly releaseNotes: string;
  readonly appStore: AppStoreListing;
  readonly play: PlayListing;
}

/**
 * Store length limits, in Unicode code points. The keyword limit counts the
 * comma joined string, commas included. Shared by the test and the generator.
 */
export const STORE_LIMITS = {
  appStoreName: 30,
  appStoreSubtitle: 30,
  appStoreKeywords: 100,
  appStorePromotionalText: 170,
  appStoreDescription: 4000,
  playTitle: 30,
  playShortDescription: 80,
  playFullDescription: 4000,
  releaseNotes: 500,
} as const;

export type LimitedField = keyof typeof STORE_LIMITS;

/** Latin script locales compare words; `ja` and `zh` compare substrings. */
export const LOCALE_SCRIPT: Readonly<Record<ListingLocale, "latin" | "cjk">> = {
  en: "latin",
  es: "latin",
  pt: "latin",
  fr: "latin",
  ja: "cjk",
  zh: "cjk",
};
