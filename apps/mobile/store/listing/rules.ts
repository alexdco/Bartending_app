// The one check every listing must pass. The vitest test asserts it returns
// no issues, and `store:metadata` refuses to write when it returns any, so a
// listing can never go over a store limit unnoticed. Pure: no I/O.
// Spec: docs/specs/0057-store-listing-app-icon/index.md (AC-1 to AC-4)
import { BRAND_NAME } from "@bartendingapp/shared";

import {
  LOCALE_SCRIPT,
  STORE_LIMITS,
  type LimitedField,
  type ListingLocale,
  type StoreListing,
} from "./types";

export interface ListingIssue {
  readonly locale: ListingLocale;
  readonly field: string;
  readonly message: string;
}

/** Length as both consoles count it: one per code point, CJK included. */
export const codePointLength = (text: string): number => [...text].length;

export const joinKeywords = (keywords: readonly string[]): string => keywords.join(",");

/**
 * Words for comparison in Latin script locales: NFKD with accents stripped,
 * lowercased, split on any non letter (so French apostrophes split too).
 */
export const normalizeWords = (text: string): readonly string[] =>
  text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word.length > 0);

const DIGIT = /\p{Nd}/u;
const EMOJI = /\p{Extended_Pictographic}/u;
const LATIN_ONLY = /^[\p{Script=Latin}\s]+$/u;

const containsWordSequence = (words: readonly string[], phrase: readonly string[]): boolean =>
  phrase.length > 0 &&
  words.some((_, start) => phrase.every((word, offset) => words[start + offset] === word));

/** True when `text` contains the banned entry (see `banned.ts` for the rule). */
export const containsBanned = (text: string, entry: string): boolean =>
  LATIN_ONLY.test(entry)
    ? containsWordSequence(normalizeWords(text), normalizeWords(entry))
    : text.normalize("NFKC").toLowerCase().includes(entry.normalize("NFKC").toLowerCase());

/** Every text field, with the limit field it maps to (if any). */
const textFields = (
  listing: StoreListing,
): readonly { readonly field: string; readonly text: string; readonly limit?: LimitedField }[] => [
  { field: "appStore.name", text: listing.appStore.name, limit: "appStoreName" },
  { field: "appStore.subtitle", text: listing.appStore.subtitle, limit: "appStoreSubtitle" },
  {
    field: "appStore.keywords",
    text: joinKeywords(listing.appStore.keywords),
    limit: "appStoreKeywords",
  },
  {
    field: "appStore.promotionalText",
    text: listing.appStore.promotionalText,
    limit: "appStorePromotionalText",
  },
  {
    field: "appStore.description",
    text: listing.appStore.description,
    limit: "appStoreDescription",
  },
  { field: "play.title", text: listing.play.title, limit: "playTitle" },
  {
    field: "play.shortDescription",
    text: listing.play.shortDescription,
    limit: "playShortDescription",
  },
  {
    field: "play.fullDescription",
    text: listing.play.fullDescription,
    limit: "playFullDescription",
  },
  { field: "releaseNotes", text: listing.releaseNotes, limit: "releaseNotes" },
  { field: "ageLine", text: listing.ageLine },
];

const lengthIssues = (listing: StoreListing): readonly ListingIssue[] =>
  textFields(listing).flatMap(({ field, text, limit }) => {
    const length = codePointLength(text.trim());
    if (length === 0) return [{ locale: listing.locale, field, message: "is empty" }];
    if (limit !== undefined && length > STORE_LIMITS[limit]) {
      return [
        {
          locale: listing.locale,
          field,
          message: `is ${length} characters, over the ${STORE_LIMITS[limit]} limit`,
        },
      ];
    }
    return [];
  });

const brandIssues = (listing: StoreListing): readonly ListingIssue[] =>
  [
    { field: "appStore.name", text: listing.appStore.name },
    { field: "play.title", text: listing.play.title },
  ].flatMap(({ field, text }) => {
    const rest = text.slice(BRAND_NAME.length).replace(/^[\s:：\-–—]+/u, "");
    return text.startsWith(BRAND_NAME) && rest.length > 0
      ? []
      : [
          {
            locale: listing.locale,
            field,
            message: `must start with "${BRAND_NAME}" followed by a keyword phrase`,
          },
        ];
  });

const duplicates = (values: readonly string[]): readonly string[] => [
  ...new Set(values.filter((value, index) => values.indexOf(value) !== index)),
];

const keywordIssues = (listing: StoreListing): readonly ListingIssue[] => {
  const { keywords, name, subtitle } = listing.appStore;
  const issue = (message: string): ListingIssue => ({
    locale: listing.locale,
    field: "appStore.keywords",
    message,
  });

  const shapeIssues = keywords.flatMap((keyword) =>
    keyword.includes(",") || keyword !== keyword.trim() || keyword.length === 0
      ? [issue(`"${keyword}" must be non empty, with no comma and no surrounding spaces`)]
      : [],
  );

  if (LOCALE_SCRIPT[listing.locale] === "latin") {
    const taken = new Set([...normalizeWords(name), ...normalizeWords(subtitle)]);
    const words = keywords.flatMap((keyword) => normalizeWords(keyword));
    const repeated = [...new Set(words.filter((word) => taken.has(word)))];
    return [
      ...shapeIssues,
      ...repeated.map((word) => issue(`"${word}" already appears in the name or subtitle`)),
      ...duplicates(words).map((word) => issue(`"${word}" appears more than once`)),
    ];
  }

  const normalized = keywords.map((keyword) => keyword.normalize("NFKC").toLowerCase());
  const nameAndSubtitle = `${name}\n${subtitle}`.normalize("NFKC").toLowerCase();
  return [
    ...shapeIssues,
    ...normalized
      .filter((keyword) => nameAndSubtitle.includes(keyword))
      .map((keyword) => issue(`"${keyword}" already appears in the name or subtitle`)),
    ...duplicates(normalized).map((keyword) => issue(`"${keyword}" appears more than once`)),
  ];
};

const contentIssues = (
  listing: StoreListing,
  banned: readonly string[],
): readonly ListingIssue[] => {
  const ageLine = listing.ageLine.trim();
  const ending = [
    { field: "appStore.description", text: listing.appStore.description },
    { field: "play.fullDescription", text: listing.play.fullDescription },
  ].flatMap(({ field, text }) =>
    text.trimEnd().endsWith(ageLine)
      ? []
      : [{ locale: listing.locale, field, message: "must end with the age line" }],
  );

  const perField = textFields(listing).flatMap(({ field, text }) => [
    ...(DIGIT.test(text) ? [{ locale: listing.locale, field, message: "contains a number" }] : []),
    ...(EMOJI.test(text) ? [{ locale: listing.locale, field, message: "contains an emoji" }] : []),
    ...banned
      .filter((entry) => containsBanned(text, entry))
      .map((entry) => ({
        locale: listing.locale,
        field,
        message: `contains the banned ranking word "${entry}"`,
      })),
  ]);

  return [...ending, ...perField];
};

/** Every rule a listing breaks; an empty array means it is ready to push. */
export const findListingIssues = (
  listing: StoreListing,
  banned: readonly string[],
): readonly ListingIssue[] => [
  ...lengthIssues(listing),
  ...brandIssues(listing),
  ...keywordIssues(listing),
  ...contentIssues(listing, banned),
];

export const formatIssue = ({ locale, field, message }: ListingIssue): string =>
  `${locale} ${field} ${message}`;
